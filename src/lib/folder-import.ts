export type FolderFile = { name: string; size: number; type: string; webkitRelativePath: string };
export type FolderChapter<T> = { number: string; title: string; files: T[]; archive?: T; size: number };

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const types: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
export function imageType(name: string) { return types[name.split(".").at(-1)?.toLowerCase() ?? ""]; }
export function chapterNumber(name: string) {
  const match = /^(?:(?:chapter|chương)\s*)?(\d{1,6}(?:\.\d{1,2})?)$/i.exec(name.normalize("NFC").trim());
  return match && Number(match[1]) > 0 ? String(Number(match[1])) : null;
}

// Browser directory selections contain relative paths, never absolute disk paths.
export function scanFolder<T extends FolderFile>(files: T[]) {
  const chapters = new Map<string, FolderChapter<T>>();
  const owners = new Map<string, string>();
  const notices: string[] = [];
  const problems: string[] = [];
  const ignoredFiles: string[] = [];
  for (const file of files) {
    const parts = file.webkitRelativePath.split("/");
    const archive = parts.length === 2 && /\.cbz$/i.test(file.name);
    const title = archive ? file.name.slice(0, -4) : parts[1] ?? "";
    const number = chapterNumber(title);
    if (parts.some((part) => part.startsWith(".") || part === "__MACOSX") || !number || (!archive && (parts.length !== 3 || !imageType(file.name)))) {
      ignoredFiles.push(file.webkitRelativePath || file.name); continue;
    }
    const owner = archive ? file.name : parts[1];
    if (owners.has(number) && owners.get(number) !== owner) {
      problems.push(`Trùng số chương ${number}: ${owners.get(number)} và ${owner}.`); continue;
    }
    owners.set(number, owner);
    const chapter = chapters.get(number) ?? { number, title, files: [], size: 0 };
    if (archive) chapter.archive = file;
    else chapter.files.push(file);
    chapter.size += file.size;
    if (!file.size || (!archive && file.size > MAX_IMAGE_BYTES)) problems.push(`${file.webkitRelativePath}: ảnh rỗng hoặc vượt 15 MiB.`);
    chapters.set(number, chapter);
  }
  for (const chapter of chapters.values()) {
    chapter.files.sort((a, b) => order.compare(a.name, b.name));
    if (chapter.files.length > 100) problems.push(`${chapter.title}: vượt 100 ảnh/chương.`);
    if (chapter.size > 80 * 1024 * 1024) problems.push(`${chapter.title}: vượt 80 MiB/chương.`);
    if (chapter.title.trim().length > 255) problems.push(`${chapter.title}: tên chương vượt 255 ký tự.`);
  }
  if (ignoredFiles.length) notices.push(`Bỏ qua ${ignoredFiles.length} tệp không đúng cấu trúc hoặc định dạng (gồm metadata và thư mục lồng sâu).`);
  if (!chapters.size) problems.push("Không tìm thấy chương. Chọn thư mục gốc chứa Chương 1/01.jpg, Chapter 1/01.jpg hoặc Chương 1.cbz.");
  return { chapters: [...chapters.values()].sort((a, b) => Number(a.number) - Number(b.number)), notices, problems, ignoredFiles };
}
