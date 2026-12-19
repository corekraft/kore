export interface Beat {
  beat: () => void;
  beatWithin: (milliseconds: number) => boolean;
}

export function createBeat(now: () => number): Beat {
  let lastBeatAt: number | undefined;
  return {
    beat: () => {
      lastBeatAt = now();
    },
    beatWithin: (milliseconds) =>
      lastBeatAt !== undefined && now() - lastBeatAt <= milliseconds,
  };
}
