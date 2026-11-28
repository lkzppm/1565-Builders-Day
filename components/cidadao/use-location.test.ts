import { describe, expect, it, vi } from "vitest";
import { createLocationStore } from "./use-location";

type Success = PositionCallback;
type Failure = PositionErrorCallback;

/** A geolocation that answers when the test says so. */
function fakeGeo() {
  const pending: { ok: Success; fail: Failure }[] = [];
  const watches = new Map<number, Success>();
  let nextId = 1;
  const geo = {
    getCurrentPosition: vi.fn((ok: Success, fail: Failure) => {
      pending.push({ ok, fail });
    }),
    watchPosition: vi.fn((ok: Success) => {
      const id = nextId++;
      watches.set(id, ok);
      return id;
    }),
    clearWatch: vi.fn((id: number) => {
      watches.delete(id);
    }),
  };
  const position = (lat: number, lng: number, accuracy = 30) =>
    ({ coords: { latitude: lat, longitude: lng, accuracy }, timestamp: 0 }) as GeolocationPosition;
  return {
    geo: geo as unknown as Geolocation,
    spies: geo,
    watches,
    answer(lat: number, lng: number, accuracy = 30) {
      pending.shift()?.ok(position(lat, lng, accuracy));
    },
    refuse(code: 1 | 2 | 3) {
      pending.shift()?.fail({ code } as GeolocationPositionError);
    },
    move(lat: number, lng: number, accuracy = 12) {
      for (const ok of watches.values()) ok(position(lat, lng, accuracy));
    },
  };
}

// Central do Brasil, and a point in São Paulo.
const RIO = [-22.9035, -43.1912] as const;
const SAO_PAULO = [-23.55, -46.63] as const;

describe("createLocationStore", () => {
  it("does not touch geolocation until locate() is called", () => {
    const getGeo = vi.fn();
    const store = createLocationStore(getGeo);
    store.setVisible(true);
    expect(getGeo).not.toHaveBeenCalled();
    expect(store.getSnapshot().location).toEqual({ state: "off" });
  });

  it("goes asking, then ok with a gps origin, then follows the person", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const done = store.locate();
    expect(store.getSnapshot().location.state).toBe("asking");
    fake.answer(...RIO);
    const state = await done;
    expect(state).toMatchObject({ state: "live", place: { source: "gps", accuracyM: 30 } });
    expect(fake.watches.size).toBe(1);
    fake.move(-22.91, -43.2);
    expect(store.getSnapshot().location).toMatchObject({
      state: "live",
      place: { lat: -22.91, accuracyM: 12, label: "Minha localização" },
    });
  });

  it("tells a refusal from a position that could not be read", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const denied = store.locate();
    fake.refuse(1);
    expect((await denied).state).toBe("denied");
    const timeout = store.locate();
    fake.refuse(3);
    expect((await timeout).state).toBe("unavailable");
  });

  it("is unavailable without geolocation at all", async () => {
    const store = createLocationStore(() => undefined);
    expect((await store.locate()).state).toBe("unavailable");
  });

  it("says outside when the fix is not in the city, and does not watch", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const done = store.locate();
    fake.answer(...SAO_PAULO);
    expect(await done).toMatchObject({ state: "outside", place: { lat: SAO_PAULO[0] } });
    expect(fake.watches.size).toBe(0);
  });

  it("stops watching while hidden and starts again when visible", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const done = store.locate();
    fake.answer(...RIO);
    await done;
    store.setVisible(false);
    expect(fake.watches.size).toBe(0);
    store.setVisible(true);
    expect(fake.watches.size).toBe(1);
  });

  it("does not use a fix vaguer than 100 m, and keeps the last good one while watching", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const first = store.locate();
    fake.answer(...RIO, 450);
    expect(await first).toEqual({ state: "unavailable" });
    expect(store.getSnapshot().imprecise).toBe(true);
    const second = store.locate();
    fake.answer(...RIO);
    await second;
    fake.move(-22.95, -43.18, 300);
    expect(store.getSnapshot()).toMatchObject({
      location: { state: "live", place: { lat: RIO[0] } },
      imprecise: true,
    });
  });

  it("ignores an answer that arrives after stop()", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const done = store.locate();
    store.stop();
    fake.answer(...RIO);
    await done;
    expect(store.getSnapshot().location).toEqual({ state: "off" });
    expect(fake.watches.size).toBe(0);
  });

  it("dispose ends the watch", async () => {
    const fake = fakeGeo();
    const store = createLocationStore(() => fake.geo);
    const done = store.locate();
    fake.answer(...RIO);
    await done;
    store.dispose();
    expect(fake.spies.clearWatch).toHaveBeenCalled();
    expect(fake.watches.size).toBe(0);
  });
});
