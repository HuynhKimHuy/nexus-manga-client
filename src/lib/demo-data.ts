import type { Chapter, Manga } from "./types";

// Presentation fixtures are used only when NEXUS_API_URL is not configured.
const updated = "2026-11-22T10:00:00.000Z";
export const demoMangas: Manga[] = [
  {
    id: "jujutsu-kaisen",
    slug: "jujutsu-kaisen",
    title: "Jujutsu Kaisen",
    alternateTitle: "Chú thuật hồi chiến",
    cover: "/images/jujutsu-kaisen.jpg",
    author: "Gege Akutami",
    comicType: "unknown",
    status: "completed",
    rating: 4.8,
    views: 1289340,
    year: 2018,
    updatedAt: updated,
    genres: ["Hành động", "Siêu nhiên", "Học đường"],
    latestChapter: 271,
    description:
      "Yuji Itadori, một học sinh trung học có thể lực phi thường, vô tình nuốt phải một vật nguyền và bị cuốn vào thế giới của những lời nguyền. Từ đó, cậu gia nhập Trường Chú thuật Tokyo để chiến đấu và bảo vệ mọi người. Một hành trình nơi ranh giới giữa thiện và ác không bao giờ đơn giản như ta nghĩ.",
  },
  {
    id: "chainsaw-man",
    slug: "chainsaw-man",
    title: "Chainsaw Man",
    alternateTitle: "Thợ săn quỷ",
    cover: "/images/chainsaw-man.jpg",
    author: "Tatsuki Fujimoto",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.8,
    views: 985400,
    year: 2018,
    updatedAt: "2026-11-21T12:00:00Z",
    genres: ["Hành động", "Kinh dị", "Siêu nhiên"],
    latestChapter: 178,
    description:
      "Denji chỉ mơ về một cuộc sống bình thường. Khi hợp nhất với người bạn quỷ cưa Pochita, cậu trở thành Chainsaw Man và bắt đầu cuộc sống mới giữa những thợ săn quỷ.",
  },
  {
    id: "one-piece",
    slug: "one-piece",
    title: "One Piece",
    alternateTitle: "Đảo hải tặc",
    cover: "/images/one-piece.jpg",
    author: "Eiichiro Oda",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.9,
    views: 2485000,
    year: 1997,
    updatedAt: "2026-11-22T12:00:00Z",
    genres: ["Phiêu lưu", "Hành động", "Hài hước"],
    latestChapter: 1129,
    description:
      "Monkey D. Luffy cùng băng Mũ Rơm ra khơi tìm kiếm kho báu huyền thoại One Piece. Trên đại hải trình, những người bạn cùng theo đuổi tự do, ước mơ và những cuộc phiêu lưu không có điểm dừng.",
  },
  {
    id: "spy-x-family",
    slug: "spy-x-family",
    title: "Spy × Family",
    alternateTitle: "Gia đình điệp viên",
    cover: "/images/spy-x-family.jpg",
    author: "Tatsuya Endo",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.7,
    views: 756200,
    year: 2019,
    updatedAt: "2026-11-21T08:00:00Z",
    genres: ["Hài hước", "Gia đình", "Hành động"],
    latestChapter: 107,
    description:
      "Một điệp viên, một sát thủ và một cô bé có khả năng đọc suy nghĩ trở thành gia đình. Ai cũng giữ bí mật của riêng mình, nhưng những khoảnh khắc bên nhau lại chân thành hơn bao giờ hết.",
  },
  {
    id: "solo-leveling",
    slug: "solo-leveling",
    title: "Solo Leveling",
    alternateTitle: "Tôi thăng cấp một mình",
    cover: "/images/solo-leveling.jpg",
    author: "Chugong",
    comicType: "unknown",
    status: "completed",
    rating: 4.9,
    views: 1678000,
    year: 2018,
    updatedAt: "2026-11-20T12:00:00Z",
    genres: ["Hành động", "Giả tưởng", "Phiêu lưu"],
    latestChapter: 200,
    description:
      "Từ thợ săn yếu nhất thế giới, Sung Jinwoo có được khả năng thăng cấp độc nhất. Càng bước sâu vào các hầm ngục, cậu càng đến gần bí mật về sức mạnh và vận mệnh của mình.",
  },
  {
    id: "blue-lock",
    slug: "blue-lock",
    title: "Blue Lock",
    alternateTitle: "Khóa xanh",
    cover: "/images/blue-lock.jpg",
    author: "Muneyuki Kaneshiro",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.6,
    views: 642100,
    year: 2018,
    updatedAt: "2026-11-22T08:00:00Z",
    genres: ["Thể thao", "Học đường", "Tâm lý"],
    latestChapter: 276,
    description:
      "Yoichi Isagi tham gia dự án Blue Lock, nơi những tiền đạo trẻ xuất sắc nhất cạnh tranh để trở thành số một. Một giấc mơ bóng đá được đánh đổi bằng tất cả khát khao và bản ngã.",
  },
  {
    id: "frieren",
    slug: "frieren",
    title: "Frieren",
    alternateTitle: "Pháp sư tiễn táng",
    cover: "/images/frieren.jpg",
    author: "Kanehito Yamada",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.9,
    views: 589000,
    year: 2020,
    updatedAt: "2026-11-21T10:00:00Z",
    genres: ["Phiêu lưu", "Giả tưởng", "Đời thường"],
    latestChapter: 137,
    description:
      "Sau khi hành trình đánh bại Ma Vương kết thúc, pháp sư elf Frieren lên đường một lần nữa. Chuyến đi mới là hành trình thấu hiểu những người bạn, những ký ức và ý nghĩa của thời gian.",
  },
  {
    id: "dandadan",
    slug: "dandadan",
    title: "Dandadan",
    alternateTitle: "Cuộc chiến siêu nhiên",
    cover: "/images/dandadan.jpg",
    author: "Yukinobu Tatsu",
    comicType: "unknown",
    status: "ongoing",
    rating: 4.7,
    views: 478000,
    year: 2021,
    updatedAt: "2026-11-22T06:00:00Z",
    genres: ["Siêu nhiên", "Hài hước", "Hành động"],
    latestChapter: 171,
    description:
      "Momo tin vào ma, Okarun tin vào người ngoài hành tinh. Một cuộc cá cược đưa cả hai vào thế giới siêu nhiên đầy bất ngờ, những trận chiến kỳ lạ và một tình bạn không giống ai.",
  },
  {
    id: "demon-slayer",
    slug: "demon-slayer",
    title: "Demon Slayer",
    alternateTitle: "Thanh gươm diệt quỷ",
    cover: "/images/demon-slayer.jpg",
    author: "Koyoharu Gotouge",
    comicType: "unknown",
    status: "completed",
    rating: 4.8,
    views: 1452000,
    year: 2016,
    updatedAt: "2026-11-19T12:00:00Z",
    genres: ["Hành động", "Siêu nhiên", "Phiêu lưu"],
    latestChapter: 205,
    description:
      "Tanjiro gia nhập Sát Quỷ Đội để tìm cách đưa em gái Nezuko trở lại thành người. Cùng những người bạn mới, cậu chiến đấu bằng lòng dũng cảm và sự tử tế không bao giờ tắt.",
  },
  {
    id: "berserk",
    slug: "berserk",
    title: "Berserk",
    alternateTitle: "Kiếm sĩ đen",
    cover: "/images/berserk.jpg",
    author: "Kentaro Miura",
    comicType: "unknown",
    status: "hiatus",
    rating: 4.9,
    views: 1150000,
    year: 1989,
    updatedAt: "2026-11-18T12:00:00Z",
    genres: ["Hành động", "Giả tưởng", "Tâm lý"],
    latestChapter: 376,
    description:
      "Guts, kiếm sĩ mang thanh đại kiếm, đi qua một thế giới khắc nghiệt để đối diện số phận. Một thiên sử thi về ý chí, tình bạn và khát vọng tìm lại ánh sáng.",
  },
];

export const allGenres = [
  "Hành động",
  "Phiêu lưu",
  "Siêu nhiên",
  "Giả tưởng",
  "Hài hước",
  "Học đường",
  "Thể thao",
  "Tâm lý",
  "Gia đình",
  "Đời thường",
  "Kinh dị",
];

export function demoChapters(mangaId: string): Chapter[] {
  const manga = demoMangas.find((item) => item.id === mangaId);
  if (!manga) return [];
  return Array.from({ length: manga.latestChapter ?? 0 }, (_, index) => {
    const number = (manga.latestChapter ?? 0) - index;
    return {
      id: String(number),
      mangaId,
      number,
      title:
        index === 0 ? "Hành trình tiếp nối" : number === 1 ? "Khởi đầu" : null,
      updatedAt: manga.updatedAt,
      pages:
        mangaId === "jujutsu-kaisen"
          ? Array.from(
              { length: 9 },
              (_, page) => `/images/reader-${page + 1}.jpg`,
            )
          : [],
    };
  });
}
