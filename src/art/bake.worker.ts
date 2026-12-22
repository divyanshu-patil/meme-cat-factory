import { alphaMask, bounds } from '../pixels.ts';
import { type Job, runJob } from './jobs.ts';

self.onmessage = ({ data: { key, job } }: MessageEvent<{ key: string; job: Job }>) => {
  const { canvas, px, py, res } = runJob(job), b = bounds(alphaMask(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)), canvas.width) ?? [0, 0, 1, 1];
  const img = canvas.transferToImageBitmap();
  (self as unknown as Worker).postMessage({ key, sprite: { img, px, py, res, box: [(b[0] - px) / res, (b[1] - py) / res, (b[0] + b[2] - px) / res, (b[1] + b[3] - py) / res] } }, [img]);
};
