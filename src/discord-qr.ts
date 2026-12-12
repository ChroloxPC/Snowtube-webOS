import qrcode from 'qrcode-generator';

export function renderQrCanvasElement(url: string): HTMLCanvasElement {
  const qr = qrcode(0, 'L');
  qr.addData(url);
  qr.make();

  const count = qr.getModuleCount();
  const margin = 4;
  const cellSize = 11;
  const totalPx = (count + margin * 2) * cellSize;

  const canvas = document.createElement('canvas');
  canvas.width = totalPx;
  canvas.height = totalPx;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.imageRendering = 'pixelated';

  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Slightly softer white reduces OLED/LED bloom on TV cameras in dim rooms.
    ctx.fillStyle = '#f2f5f9';
    ctx.fillRect(0, 0, totalPx, totalPx);
    ctx.fillStyle = '#000000';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(
            (c + margin) * cellSize,
            (r + margin) * cellSize,
            cellSize,
            cellSize
          );
        }
      }
    }
  }

  return canvas;
}
