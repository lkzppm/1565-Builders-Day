import {
  CAR_PITCH_METERS,
  forEachTrain,
  type MetroLine,
  pointOnTrack,
  trackPosition,
  trainId,
} from "@/lib/traffic/metro";

/** One train on this frame. Pooled and rewritten every frame: read it, don't keep it. */
export type TrainNow = {
  id: string;
  line: MetroLine;
  direction: 0 | 1;
  kmh: number;
  /** The train's center. */
  position: [number, number, number];
};

/** One car of a train on this frame, as SimpleMeshLayer draws it. Pooled like TrainNow. */
export type CarNow = {
  train: TrainNow;
  position: [number, number, number];
  /** [pitch, yaw, roll]; yaw is minus the compass bearing. */
  orientation: [number, number, number];
};

/**
 * The estimated trains (lib/traffic/metro.ts) placed for one frame, car by car along the track.
 * Objects come from pools that grow to the busiest frame seen, so a frame allocates only the
 * arrays it hands to deck.gl.
 */
export class MetroFrame {
  trains: TrainNow[] = [];
  cars: CarNow[] = [];
  private trainPool: TrainNow[] = [];
  private carPool: CarNow[] = [];
  private byId = new Map<string, TrainNow>();
  private point = [0, 0, 0];

  /**
   * `scale` stretches cars and the gaps between them alike, so a train stays readable at city
   * zoom. `only` keeps one line ("L1") or a set of them; null keeps all; any other string keeps none.
   */
  update(timeMs: number, scale: number, only: string | ReadonlySet<string> | null) {
    const trains: TrainNow[] = [];
    const cars: CarNow[] = [];
    this.byId.clear();
    forEachTrain(timeMs, (line, direction, trip, meters, kmh) => {
      if (only !== null && (typeof only === "string" ? line.id !== only : !only.has(line.id))) {
        return;
      }
      const train = this.trainPool[trains.length] ?? this.newTrain(line);
      this.trainPool[trains.length] = train;
      train.id = trainId(line.id, direction, trip);
      train.line = line;
      train.direction = direction;
      train.kmh = kmh;
      const center = trackPosition(line, direction, meters);
      pointOnTrack(line, center, train.position);
      train.position[2] = 0;
      trains.push(train);
      this.byId.set(train.id, train);
      // Car 0 leads: ahead of the center in the direction of travel.
      const ahead = direction === 0 ? 1 : -1;
      for (let k = 0; k < line.cars; k++) {
        const car = this.carPool[cars.length] ?? this.newCar(train);
        this.carPool[cars.length] = car;
        car.train = train;
        const at = center + ahead * ((line.cars - 1) / 2 - k) * CAR_PITCH_METERS * scale;
        pointOnTrack(line, at, this.point);
        car.position[0] = this.point[0];
        car.position[1] = this.point[1];
        car.orientation[1] = -(this.point[2] + (direction === 0 ? 0 : 180));
        cars.push(car);
      }
    });
    this.trains = trains;
    this.cars = cars;
  }

  position(id: string): readonly [number, number] | undefined {
    const train = this.byId.get(id);
    return train ? [train.position[0], train.position[1]] : undefined;
  }

  private newTrain(line: MetroLine): TrainNow {
    return { id: "", line, direction: 0, kmh: 0, position: [0, 0, 0] };
  }

  private newCar(train: TrainNow): CarNow {
    return { train, position: [0, 0, 0], orientation: [0, 0, 0] };
  }
}
