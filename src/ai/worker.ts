import { chooseSquads, type Difficulty, type Known, type Placement } from './opponent.ts';

export interface AiRequest { id: number; known: Known[]; count: number; difficulty: Difficulty }
export interface AiReply { id: number; squads: Placement[] }

self.onmessage = (e: MessageEvent<AiRequest>) => {
  const { id, known, count, difficulty } = e.data;
  (self as unknown as { postMessage(m: AiReply): void }).postMessage({ id, squads: chooseSquads(1, known, count, difficulty) });
};
