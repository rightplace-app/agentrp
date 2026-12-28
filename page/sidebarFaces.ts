/** Agents' faces for the sidebar's rows, which take a picture: round and ringed, as on the pages. */
import { useEffect, useState } from "react";

const SIZE = 40;

export function useSidebarFaces(agents: readonly { id: string; name: string; color: string; portrait?: string | null }[]): ReadonlyMap<string, string> {
  const [faces, setFaces] = useState<ReadonlyMap<string, string>>(new Map());
  const key = agents.map((a) => `${a.id}|${a.name}|${a.color}|${a.portrait?.length ?? 0}|${a.portrait?.slice(-24) ?? ""}`).join(",");
  useEffect(() => {
    let live = true;
    void Promise.all(agents.map(async (a) => [a.id, await face(a)] as const)).then((drawn) => {
      if (live) setFaces(new Map(drawn.flatMap(([id, image]) => (image ? [[id, image] as const] : []))));
    });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return faces;
}

async function face({ name, color, portrait }: { name: string; color: string; portrait?: string | null }): Promise<string | null> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    const pen = canvas.getContext("2d");
    if (!pen) return null;
    pen.beginPath();
    pen.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
    if (portrait) {
      const picture = new Image();
      picture.src = portrait;
      await picture.decode();
      pen.clip();
      pen.imageSmoothingQuality = "high";
      pen.drawImage(picture, 0, 0, SIZE, SIZE);
    } else {
      // See-through under a full ring, so that it fits a light and a dark sidebar.
      pen.fillStyle = color;
      pen.globalAlpha = 0.3;
      pen.fill();
      pen.globalAlpha = 1;
      pen.lineWidth = 3;
      pen.strokeStyle = color;
      pen.beginPath();
      pen.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 1.5, 0, Math.PI * 2);
      pen.stroke();
      pen.font = `600 ${SIZE * 0.5}px -apple-system, "Segoe UI", sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText([...name.trim()][0]?.toUpperCase() ?? "?", SIZE / 2, SIZE / 2 + 1);
    }
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}
