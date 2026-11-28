import { ts } from "../core.ts";
const env = (k: string, d: number) => (process.env[k] ? Number(process.env[k]) : d);
/** Instantes de treino em cada sábado do histórico: de 13:00Z+INI min até 14:10Z a cada PASSO s (a resposta precisa de 20 min à frente). */
export const instantesTreino = (dia: string) => {
  const out: number[] = [];
  const fim = ts(dia + "T14:10:00Z"), passo = env("ONIBUS_PASSO", 300), ini = ts(dia + "T13:00:00Z") + env("ONIBUS_INI", 30) * 60;
  for (let t = fim; t >= ini; t -= passo) out.unshift(t);
  return out;
};
