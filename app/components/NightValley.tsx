import { useLayoutEffect, useRef } from "react";

// Draw in whole pixels. The ridge lines and trees adapt to the width of the sky.
function paint(canvas: HTMLCanvasElement) {
  const w = (canvas.width = Math.max(
    190,
    Math.min(900, Math.round((320 * canvas.clientWidth) / canvas.clientHeight)),
  ));
  const h = (canvas.height = 320);
  const ctx = canvas.getContext("2d")!;
  let seed = 814;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(x),
      Math.round(y),
      Math.round(width),
      Math.round(height),
    );
  };
  const sky = ctx.createLinearGradient(0, 0, 0, 255);
  for (const [p, color] of [
    [0, "#060f19"],
    [0.4, "#0c2030"],
    [0.65, "#164153"],
    [0.82, "#377d7c"],
    [1, "#bde3a6"],
  ] as const)
    sky.addColorStop(p, color);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const compact = w < 400;
  const glow = (x: number, y: number, r: number, center: string) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, center);
    gradient.addColorStop(1, "transparent");
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  for (let i = 0; i < w * 0.57; i++) {
    const x = random() * w,
      y = random() * 201;
    if (
      y < 34 ||
      (Math.abs(x - w / 2) < Math.min(130, w * 0.42) &&
        y > 44 &&
        random() < 0.95)
    )
      continue;
    const light = random();
    rect(
      x,
      y,
      1,
      1,
      light > 0.92 ? "#bfffe7" : light > 0.53 ? "#85c2c08c" : "#659bb16b",
    );
    if (light > 0.965) {
      glow(x, y, 7, "#99f6d63b");
      rect(x - 1, y, 3, 1, "#aaffda9c");
      rect(x, y - 1, 1, 3, "#bbffdeba");
    }
  }
  const mx = Math.floor(w * (compact ? 0.89 : 0.81)),
    my = compact ? 52 : 85,
    r = compact ? 8 : 15;
  glow(mx, my, r * 3.8, "#79efce40");
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      if (
        x * x + y * y <= r * r &&
        (x - r * 0.43) ** 2 + (y + r * 0.35) ** 2 > r * r * 0.84
      )
        rect(mx + x, my + y, 1, 1, "#e2ffe1");
    }
  // Horizontal wisps above the peaks.
  for (let i = 0; i < 34; i++) {
    const x = (random() < 0.5 ? random() * 0.27 : 1 - random() * 0.27) * w,
      y = 125 + random() * 85 + (compact ? 47 : 0);
    for (let k = 0; k < 8; k++)
      rect(
        x + random() * 39 - 20,
        y - random() * 5,
        random() * 32 + 4,
        random() * 2 + 1,
        "#79d3c019",
      );
  }
  function pine(x: number, base: number, size: number, color: string) {
    rect(x, base - size, Math.max(1, size / 27), size + 1, color);
    for (let j = 2; j < size * 0.92; j++) {
      const radius = Math.floor(
        (0.4 + random() * 0.6) *
          (j * 0.22) *
          (1 - ((j % Math.ceil(size / 7)) / size) * 2),
      );
      rect(x - radius, base - size + j, radius * 2 + 1, 1, color);
      if (size > 18 && random() < 0.65) {
        rect(x - radius - 1, base - size + j + 1, 2, 1, color);
        rect(x + radius, base - size + j + 1, 2, 1, color);
      }
    }
  }
  function ridge(
    points: number[],
    color: string,
    highlight: string,
    trees: number,
  ) {
    let drift = 0;
    for (let x = 0; x < w; x++) {
      const t = (x / w) * (points.length - 1),
        i = Math.floor(t);
      drift = drift * 0.88 + random() * 3 - 1.5;
      const y = Math.round(
        points[i]! +
          (points[i + 1]! - points[i]!) * (t - i) +
          drift +
          (compact ? 37 : 0),
      );
      rect(x, y, 1, h, color);
      if (trees) {
        if (random() < 0.6) pine(x, y + 3, 4 + random() * trees, color);
      } else {
        const lit = (points[i + 1]! - points[i]!) * (x > w / 2 ? -1 : 1) > 0;
        const depth = lit
          ? 4 + Math.sin(x * 0.34) * 3 + random() * 7
          : random() * 3;
        rect(x, y, 1, depth, highlight);
        for (let k = 0; k < 4; k++)
          rect(x, y + depth + random() * 9, 1, 2, highlight + "66");
      }
    }
  }
  ridge(
    [
      162, 137, 168, 147, 183, 174, 209, 215, 231, 215, 199, 180, 193, 154, 138,
      162, 135,
    ],
    "#306770",
    "#498d8c",
    0,
  );
  ridge(
    [
      176, 156, 183, 174, 199, 217, 211, 229, 248, 239, 217, 209, 185, 197, 160,
      181, 164,
    ],
    "#20505a",
    "#307175",
    0,
  );
  ridge(
    [173, 189, 203, 206, 228, 247, 258, 238, 222, 205, 185, 172, 188],
    "#123b45",
    "",
    8,
  );
  ridge(
    [202, 211, 229, 236, 251, 275, 253, 236, 228, 203, 190],
    "#0c2b34",
    "",
    16,
  );
  ridge([218, 241, 263, 282, 291, 273, 242, 216], "#071d25", "", 26);
  // Tall foreground trees frame the map while leaving the headline clear.
  for (const side of [0, 1]) {
    for (let i = 0; i < w * 0.095; i++) {
      const t = random() * 0.225,
        x = (side ? 1 - t : t) * w;
      pine(
        x,
        290,
        Math.max(20, (146 - 480 * t) * (0.44 + 0.6 * random())),
        "#071922",
      );
    }
    for (const [t, size] of [
      [0.015, 135],
      [0.058, 96],
      [0.103, 69],
      [0.144, 49],
    ] as const)
      pine(
        (side ? 1 - t : t) * w,
        273,
        size * (side ? 0.93 : 1) * (compact ? 0.66 : 1),
        "#05141b",
      );
  }
  for (let i = 0; i < w * 0.25; i++) {
    const x = random() * w,
      y = 203 + random() * 85;
    if (Math.abs(x - w / 2) < w * 0.33) continue;
    glow(x, y, 4, "#b8ff832e");
    rect(x, y, 1, 1, random() > 0.6 ? "#dcff9d" : "#7bf7ad94");
  }
  const shade = ctx.createLinearGradient(0, 257, 0, h);
  shade.addColorStop(0, "#06111700");
  shade.addColorStop(1, "#061117");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 257, w, h - 257);
}
export function NightValley() {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const observer = new ResizeObserver(() => paint(canvas));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas className="valley" aria-hidden="true" ref={ref} />;
}
