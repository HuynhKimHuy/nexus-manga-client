"use client";

import { useMemo } from "react";
import { RefreshCw, Shapes } from "lucide-react";
import { normalizeComicType } from "@/lib/comic-types.mjs";
import { editableComicTypes, groupComicsByType } from "@/lib/comic-type-groups.mjs";
import { useCatalog } from "./providers";
import { MangaCard, SectionHeading } from "./ui";
import styles from "./comic-types.module.css";

export function ComicTypeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { comicTypes, comicTypesLoading, comicTypesError, retryComicTypes } = useCatalog();
  const options = editableComicTypes(comicTypes);
  return <div className={styles.typeField}>
    <label>Loại truyện<select name="comicType" required value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    <p>Chọn Manga, Manhwa, Manhua… Thể loại nội dung như hành động, lãng mạn được chọn riêng.</p>
    {comicTypesLoading && <p role="status">Đang cập nhật danh sách loại truyện… Bạn vẫn có thể chọn và lưu.</p>}
    {comicTypesError && <div className={styles.notice}><span>Chưa tải được danh mục từ máy chủ. Bạn vẫn có thể chọn các loại truyện được hỗ trợ.</span><button type="button" onClick={retryComicTypes}><RefreshCw size={14} />Tải lại danh mục</button></div>}
  </div>;
}

export function ComicTypeStatus() {
  const { comicTypesLoading, comicTypesError, retryComicTypes } = useCatalog();
  if (comicTypesLoading) return <p className={styles.notice} role="status"><RefreshCw size={15} className="auth-spinner" />Đang tải phân loại truyện…</p>;
  if (comicTypesError) return <div className={styles.notice} role="alert"><span>Chưa thể tải phân loại truyện. {comicTypesError}</span><button type="button" onClick={retryComicTypes}><RefreshCw size={14} />Thử lại</button></div>;
  return null;
}

export function ComicTypeFilters({ records, selected, onChange }: {
  records: { comicType?: string }[];
  selected: string;
  onChange: (value: string) => void;
}) {
  const { comicTypes } = useCatalog();
  return <section className={styles.filters} aria-label="Lọc theo loại truyện">
    <div className={styles.filterLabel}><Shapes size={16} /><strong>Phân loại truyện</strong></div>
    <ComicTypeStatus />
    <div className={styles.filterChoices}>
      <button type="button" aria-pressed={!selected} onClick={() => onChange("")}>Tất cả<span>{records.length}</span></button>
      {comicTypes.map(({ value, label }) => <button type="button" key={value} aria-pressed={selected === value} onClick={() => onChange(value)}>{label}<span>{records.filter((record) => normalizeComicType(record.comicType) === value).length}</span></button>)}
    </div>
  </section>;
}

export function ComicTypeShelves() {
  const { mangas, comicTypes } = useCatalog();
  const groups = useMemo(() => groupComicsByType(mangas, comicTypes), [mangas, comicTypes]);
  const visible = groups.filter((group) => group.mangas.length > 0);
  if (!visible.length) return null;
  return <div className={styles.shelves}>
    {visible.map(({ value, label, mangas: records }) => <section key={value} className={`home-section ${styles.shelf}`} aria-label={`Truyện ${label}`}>
      <SectionHeading title={label} href={`/browse?comicType=${value}`} />
      <div className="manga-grid">{records.slice(0, 6).map((manga, index) => <MangaCard key={manga.id} manga={manga} index={index} />)}</div>
    </section>)}
  </div>;
}
