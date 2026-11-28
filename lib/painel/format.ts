// Number formats the Prefeitura's reports share, pt-BR throughout.

const integer = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const share = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** "1.534" */
export const formatCount = (value: number) => integer.format(value);

/** "17,8": an average speed, one decimal. */
export const formatKmh = (value: number) => oneDecimal.format(value);

/** "18": a median or a rounded speed. */
export const formatKmhRounded = (value: number) => integer.format(value);

/** "22%" from 0.22. */
export const formatShare = (value: number) => share.format(value);

/** "14:32:10" from Unix seconds, in Rio's time. */
export const formatClock = (unixSeconds: number) => clock.format(new Date(unixSeconds * 1000));

/** "1 linha", "3 linhas". */
export const plural = (value: number, one: string, many: string) =>
  `${formatCount(value)} ${value === 1 ? one : many}`;

const hourMinute = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const cents = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "17:42" from epoch ms, in Rio's time. */
export const formatHourMinute = (epochMs: number) => hourMinute.format(new Date(epochMs));

/** "US$ 1,38". */
export const formatUsd = (value: number) => `US$ ${cents.format(value)}`;
