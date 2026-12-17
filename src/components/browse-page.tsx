"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Grid2X2,
  List,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { isComicType } from "@/lib/comic-types.mjs";
import { mangaHref, statusLabels, type Manga } from "@/lib/types";
import { useCatalog } from "./providers";
import { CatalogBoundary, Cover, EmptyState, MangaCard, Rating } from "./ui";
import { Modal } from "./modal";
import { ComicTypeStatus } from "./comic-types";

export function BrowsePage() {
  const params = useSearchParams();
  const [view, setView] = useState<"grid" | "list">("grid");
  return (
    <BrowseContent key={params.toString()} view={view} setView={setView} />
  );
}

function BrowseContent({
  view,
  setView,
}: {
  view: "grid" | "list";
  setView: (value: "grid" | "list") => void;
}) {
  const { mangas, comicTypes } = useCatalog();
  const params = useSearchParams();
  const router = useRouter();
  const [search, setSearch] = useState(params.get("q") || "");
  const [genres, setGenres] = useState<string[]>(params.getAll("genre"));
  const selectedComicType = isComicType(params.get("comicType")) ? params.get("comicType")! : "";
  const [comicType, setComicType] = useState(selectedComicType);
  const comicTypeLabel = comicTypes.find((type) => type.value === selectedComicType)?.label;
  const [statuses, setStatuses] = useState<string[]>(params.getAll("status"));
  const [sort, setSort] = useState(params.get("sort") || "updated");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const selectedGenres = useMemo(() => params.getAll("genre"), [params]);
  const selectedStatuses = useMemo(() => params.getAll("status"), [params]);
  const query = params.get("q")?.trim().toLocaleLowerCase("vi") || "";
  const availableGenres = useMemo(() => [...new Set(mangas.flatMap((manga) => manga.genres))], [mangas]);
  const selectedSort = params.get("sort");
  const results = useMemo(() => mangas
    .filter(
      (manga) =>
        (!query ||
          [manga.title, manga.author, manga.alternateTitle].some((value) =>
            value?.toLocaleLowerCase("vi").includes(query),
          )) &&
        (!selectedGenres.length ||
          selectedGenres.every((genre) => manga.genres.includes(genre))) &&
        (!selectedStatuses.length || selectedStatuses.includes(manga.status)) &&
        (!selectedComicType || manga.comicType === selectedComicType),
    )
    .sort((a, b) => {
      const selected = selectedSort;
      if (selected === "rating")
        return b.rating - a.rating || b.views - a.views;
      if (selected === "views") return b.views - a.views;
      if (selected === "title") return a.title.localeCompare(b.title, "vi");
      return b.updatedAt.localeCompare(a.updatedAt);
    }), [mangas, query, selectedGenres, selectedStatuses, selectedComicType, selectedSort]);
  const totalPages = Math.ceil(results.length / 12);
  const currentPage = Math.min(
    Math.max(1, Math.floor(Number(params.get("page"))) || 1),
    Math.max(totalPages, 1),
  );
  const shown = results.slice((currentPage - 1) * 12, currentPage * 12);
  const activeCount = selectedGenres.length + selectedStatuses.length + (selectedComicType ? 1 : 0);

  function navigate(nextSort = sort) {
    const next = new URLSearchParams();
    if (search.trim()) next.set("q", search.trim());
    genres.forEach((genre) => next.append("genre", genre));
    statuses.forEach((status) => next.append("status", status));
    if (comicType) next.set("comicType", comicType);
    if (nextSort !== "updated") next.set("sort", nextSort);
    router.push(`/browse${next.size ? `?${next.toString()}` : ""}`, {
      scroll: false,
    });
    setFiltersOpen(false);
  }

  function pageHref(page: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(page));
    return `/browse?${next}`;
  }
  const toggle = (values: string[], value: string) =>
    values.includes(value)
      ? values.filter((item) => item !== value)
      : [...values, value];

  const filterForm = (
    <FilterFields
      mangas={mangas}
      availableGenres={availableGenres}
      genres={genres}
      statuses={statuses}
      comicType={comicType}
      onComicType={setComicType}
      onGenre={(genre) => setGenres(toggle(genres, genre))}
      onStatus={(status) => setStatuses(toggle(statuses, status))}
      onApply={() => navigate()}
    />
  );

  return (
    <div className="container inner-page browse-page">
      <div className="breadcrumb">
        <Link href="/">Trang chủ</Link>
        <span>/</span>
        <span>Khám phá</span>
      </div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MỘT TRANG MỚI ĐANG CHỜ</span>
          <h1>
            {query ? `Kết quả cho “${params.get("q")}”` : comicTypeLabel ? `Khám phá ${comicTypeLabel}` : "Khám phá truyện"}
          </h1>
          <p>Tìm câu chuyện khiến bạn không thể ngừng lật trang.</p>
        </div>
        <span className="catalog-count">
          {mangas.length}
          <span>đầu truyện</span>
        </span>
      </div>
      <form
        className="browse-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          navigate();
        }}
      >
        <Search size={21} />
        <input
          aria-label="Tìm kiếm truyện hoặc tác giả"
          placeholder="Tên truyện, tác giả hoặc một thế giới bạn muốn khám phá..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {search && (
          <button
            type="button"
            className="icon-button"
            title="Xóa từ khóa"
            aria-label="Xóa từ khóa"
            onClick={() => setSearch("")}
          >
            <X size={17} />
          </button>
        )}
        <button className="button primary" type="submit">
          Tìm kiếm
          <ArrowRight size={16} />
        </button>
      </form>
      <div className="browse-layout">
        <aside className="filters" aria-label="Bộ lọc truyện">
          <div className="filter-heading">
            <h2>
              <SlidersHorizontal size={16} />
              Bộ lọc
            </h2>
            <button
              className="text-button"
              onClick={() => {
                setGenres([]);
                setStatuses([]);
                setComicType("");
                setSearch("");
                router.push("/browse", { scroll: false });
              }}
            >
              Đặt lại
            </button>
          </div>
          {filterForm}
        </aside>
        <section className="browse-results" aria-label="Kết quả truyện">
          <div className="results-toolbar">
            <p>
              <strong>{results.length}</strong> truyện
              {activeCount > 0 && (
                <span className="filter-active-count">
                  {activeCount} bộ lọc
                </span>
              )}
            </p>
            <div>
              <button
                className="icon-button filter-toggle"
                title="Bộ lọc"
                aria-label="Mở bộ lọc"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                <SlidersHorizontal size={18} />
              </button>
              <label className="sort-select">
                <span>Sắp xếp:</span>
                <select
                  aria-label="Sắp xếp truyện"
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    navigate(event.target.value);
                  }}
                >
                  <option value="updated">Mới cập nhật</option>
                  <option value="views">Đọc nhiều nhất</option>
                  <option value="rating">Đánh giá cao</option>
                  <option value="title">Tên A–Z</option>
                </select>
                <ChevronDown size={13} />
              </label>
              <div className="segmented view-toggle" aria-label="Kiểu hiển thị">
                <button
                  className={view === "grid" ? "active" : ""}
                  onClick={() => setView("grid")}
                  title="Dạng lưới"
                  aria-label="Dạng lưới"
                  aria-pressed={view === "grid"}
                >
                  <Grid2X2 size={16} />
                </button>
                <button
                  className={view === "list" ? "active" : ""}
                  onClick={() => setView("list")}
                  title="Dạng danh sách"
                  aria-label="Dạng danh sách"
                  aria-pressed={view === "list"}
                >
                  <List size={17} />
                </button>
              </div>
            </div>
          </div>
          <CatalogBoundary>
            {shown.length ? (
              <div className={view === "grid" ? "browse-grid" : "result-list"}>
                {shown.map((manga) =>
                  view === "grid" ? (
                    <MangaCard key={manga.id} manga={manga} />
                  ) : (
                    <Link
                      href={mangaHref(manga)}
                      key={manga.id}
                      className="result-row"
                    >
                      <Cover manga={manga} />
                      <div className="result-info">
                        <h2>{manga.title}</h2>
                        <p>{manga.author || "Đang cập nhật tác giả"}</p>
                        <p>{manga.genres.join(" · ")}</p>
                        <Rating value={manga.rating} />
                      </div>
                      <span className="status-badge">
                        {statusLabels[manga.status]}
                      </span>
                      <ArrowRight size={18} />
                    </Link>
                  ),
                )}
              </div>
            ) : (
              <EmptyState
                title="Chưa tìm thấy câu chuyện phù hợp"
                description="Thử một từ khóa khác hoặc bớt một vài bộ lọc nhé."
                action="Xóa bộ lọc"
                onAction={() => router.push("/browse")}
              />
            )}
          </CatalogBoundary>
          {totalPages > 1 && (
            <nav className="pagination" aria-label="Phân trang">
              {currentPage > 1 && (
                <Link
                  className="icon-button"
                  href={pageHref(currentPage - 1)}
                  title="Trang trước"
                  aria-label="Trang trước"
                >
                  <ArrowLeft size={16} />
                </Link>
              )}
              {Array.from({ length: totalPages }, (_, index) => (
                <Link
                  key={index}
                  className={currentPage === index + 1 ? "active" : ""}
                  aria-current={currentPage === index + 1 ? "page" : undefined}
                  href={pageHref(index + 1)}
                >
                  {index + 1}
                </Link>
              ))}
              {currentPage < totalPages && (
                <Link
                  className="icon-button"
                  href={pageHref(currentPage + 1)}
                  title="Trang sau"
                  aria-label="Trang sau"
                >
                  <ArrowRight size={16} />
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>
      {filtersOpen && (
        <Modal title="Bộ lọc truyện" onClose={() => setFiltersOpen(false)}>
          {filterForm}
        </Modal>
      )}
    </div>
  );
}

function FilterFields({
  mangas,
  availableGenres,
  genres,
  statuses,
  comicType,
  onComicType,
  onGenre,
  onStatus,
  onApply,
}: {
  mangas: Manga[];
  availableGenres: string[];
  genres: string[];
  statuses: string[];
  comicType: string;
  onComicType: (value: string) => void;
  onGenre: (genre: string) => void;
  onStatus: (status: string) => void;
  onApply: () => void;
}) {
  const { comicTypes } = useCatalog();
  return (
    <form
      className="filter-fields"
      onSubmit={(event) => {
        event.preventDefault();
        onApply();
      }}
    >
      <fieldset>
        <legend>Loại truyện</legend>
        <ComicTypeStatus />
        <label className="checkbox-label"><input type="radio" name="comicType" value="" checked={!comicType} onChange={() => onComicType("")} /><span>Tất cả</span></label>
        {comicTypes.map(({value, label}) => (
          <label className="checkbox-label" key={value}><input type="radio" name="comicType" value={value} checked={comicType === value} onChange={() => onComicType(value)} /><span>{label}</span><span className="filter-count">{mangas.filter((manga) => manga.comicType === value).length}</span></label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Trạng thái</legend>
        {Object.entries(statusLabels).map(([status, label]) => (
          <label className="checkbox-label" key={status}>
            <input
              type="checkbox"
              checked={statuses.includes(status)}
              onChange={() => onStatus(status)}
            />
            <span>{label}</span>
            <span className="filter-count">
              {mangas.filter((manga) => manga.status === status).length}
            </span>
          </label>
        ))}
      </fieldset>
      {availableGenres.length > 0 && (
        <fieldset>
          <legend>Thể loại</legend>
          {availableGenres.map((genre) => (
            <label className="checkbox-label" key={genre}>
              <input
                type="checkbox"
                checked={genres.includes(genre)}
                onChange={() => onGenre(genre)}
              />
              <span>{genre}</span>
            </label>
          ))}
        </fieldset>
      )}
      <button className="button primary apply-filters" type="submit">
        Áp dụng bộ lọc
        <ArrowRight size={15} />
      </button>
    </form>
  );
}
