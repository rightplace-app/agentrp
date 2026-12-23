/** The stored portrait's edge in pixels: sharp at the size of the page's picture on a dense screen. */
const EDGE = 256;

/** A chosen picture as the portrait: its middle square, small, as base64 of a JPEG. */
export async function portraitOf(file: File): Promise<string> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} is not a picture that can be read here.`);
  }
  try {
    const side = Math.min(picture.width, picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = EDGE;
    canvas.height = EDGE;
    const pen = canvas.getContext("2d");
    if (!pen) throw new Error("The picture could not be made smaller.");
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, EDGE, EDGE);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, EDGE, EDGE);
    return canvas.toDataURL("image/jpeg", 0.88).split(",")[1]!;
  } finally {
    picture.close();
  }
}
