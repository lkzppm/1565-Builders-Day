// Conferência dos CSVs de previsão contra o arquivo de pedidos. entrega.ts chama antes de gravar; sozinho, confere os arquivos gravados.
// Uso: node engine/onibus/conferencia.ts   (sai com código 1 se algum caso não confere)
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsvLine, readCsv, ts } from "../core.ts";

export const CABECALHO = "feita_em,id_veiculo,stop_id,chegada_prevista";
export interface ChavePedido { feita_em: string; id_veiculo: string; stop_id: string }
export interface LinhaPrevisao extends ChavePedido { chegada_prevista: string }

// identificadores são texto: "006" e "6" são chaves diferentes
const chave = (r: ChavePedido) => [r.feita_em, r.id_veiculo, r.stop_id].join(",");
const contar = (rs: ChavePedido[]) => { const m = new Map<string, number>(); for (const r of rs) m.set(chave(r), (m.get(chave(r)) ?? 0) + 1); return m; };
const amostra = (ks: string[]) => `${ks.length} (${ks.slice(0, 3).join(" | ")}${ks.length > 3 ? " ..." : ""})`;

/** Lê o texto de um CSV de previsões. Cabeçalho ou linha fora do formato de modelo-previsoes.csv é erro. */
export function lerPrevisoes(texto: string): LinhaPrevisao[] {
  const linhas = (texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto).split(/\r?\n/);
  if (linhas[linhas.length - 1] === "") linhas.pop();
  if (linhas[0] !== CABECALHO) throw new Error(`cabeçalho "${linhas[0] ?? ""}" difere de "${CABECALHO}"`);
  return linhas.slice(1).map((l, i) => {
    const c = parseCsvLine(l);
    if (c.length !== 4) throw new Error(`linha ${i + 2} tem ${c.length} colunas, esperadas 4: ${l}`);
    return { feita_em: c[0], id_veiculo: c[1], stop_id: c[2], chegada_prevista: c[3] };
  });
}

/**
 * Problemas de uma entrega frente aos pedidos (lista vazia = confere): chave que falta, sobra, se repete ou sai da ordem dos pedidos,
 * e chegada_prevista em branco, ilegível ou antes de feita_em.
 */
export function conferirEntrega(pedidos: ChavePedido[], linhas: LinhaPrevisao[]): string[] {
  const out: string[] = [];
  const quer = contar(pedidos), tem = contar(linhas);
  const faltam: string[] = [], sobram: string[] = [], repetem: string[] = [];
  for (const [k, n] of quer) if ((tem.get(k) ?? 0) < n) faltam.push(k);
  for (const [k, n] of tem) {
    const q = quer.get(k) ?? 0;
    if (!q) sobram.push(k); else if (n > q) repetem.push(k);
  }
  if (faltam.length) out.push(`faltam chaves dos pedidos: ${amostra(faltam)}`);
  if (sobram.length) out.push(`sobram chaves que não estão nos pedidos: ${amostra(sobram)}`);
  if (repetem.length) out.push(`chaves repetidas: ${amostra(repetem)}`);
  if (!out.length) {
    const i = pedidos.findIndex((p, j) => chave(p) !== chave(linhas[j]));
    if (i >= 0) out.push(`ordem diferente da dos pedidos a partir da linha ${i + 2}: ${chave(linhas[i])} no lugar de ${chave(pedidos[i])}`);
  }
  const branco: string[] = [], ilegivel: string[] = [], antes: string[] = [];
  for (const l of linhas) {
    if (!l.chegada_prevista.trim()) { branco.push(chave(l)); continue; }
    const c = ts(l.chegada_prevista);
    if (!Number.isFinite(c)) ilegivel.push(`${chave(l)} -> ${l.chegada_prevista}`);
    else if (c < ts(l.feita_em)) antes.push(`${chave(l)} -> ${l.chegada_prevista}`);
  }
  if (branco.length) out.push(`chegada_prevista em branco: ${amostra(branco)}`);
  if (ilegivel.length) out.push(`chegada_prevista ilegível: ${amostra(ilegivel)}`);
  if (antes.length) out.push(`chegada_prevista antes de feita_em: ${amostra(antes)}`);
  return out;
}

/** Confere o texto que vai ser gravado e lança erro com todos os problemas se ele não bate com os pedidos. */
export function exigirEntrega(nome: string, pedidos: ChavePedido[], texto: string): void {
  const problemas = conferirEntrega(pedidos, lerPrevisoes(texto));
  if (problemas.length) throw new Error(`${nome} não confere com os pedidos:\n- ${problemas.join("\n- ")}`);
}

if ((import.meta as { main?: boolean }).main) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
  let falhou = false;
  for (const caso of ["principal", "adicional"]) {
    const arq = join(root, `entregas/previsoes-caso-${caso}.csv`);
    const pedidos = await readCsv(join(root, `data/mobilidade/caso-${caso}/pedidos-de-previsao.csv`)) as unknown as ChavePedido[];
    try {
      if (!existsSync(arq)) throw new Error(`${arq} não existe`);
      exigirEntrega(arq, pedidos, readFileSync(arq, "utf8"));
      console.log(`ok ${arq}: ${pedidos.length} pedidos, mesmas chaves na mesma ordem, nenhuma chegada em branco ou antes de feita_em`);
    } catch (e) { falhou = true; console.error((e as Error).message); }
  }
  if (falhou) process.exit(1);
}
