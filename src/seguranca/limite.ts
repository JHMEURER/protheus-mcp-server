/**
 * Janela deslizante de 60s por ferramenta.
 * Um agente que entra em loop chamando a mesma consulta é cortado aqui, antes de chegar no AppServer.
 */
export class LimitadorDeChamadas {
  readonly #maximo: number;
  readonly #agora: () => number;
  readonly #chamadas = new Map<string, number[]>();

  constructor(maximoPorMinuto: number, agora: () => number = Date.now) {
    this.#maximo = maximoPorMinuto;
    this.#agora = agora;
  }

  /** Registra a chamada e devolve quantos segundos faltam para liberar, ou 0 se pode seguir. */
  consumir(chave: string): number {
    const agora = this.#agora();
    const janela = (this.#chamadas.get(chave) ?? []).filter((t) => agora - t < 60_000);

    if (janela.length >= this.#maximo) {
      this.#chamadas.set(chave, janela);
      return Math.ceil((60_000 - (agora - janela[0]!)) / 1000);
    }

    janela.push(agora);
    this.#chamadas.set(chave, janela);
    return 0;
  }
}
