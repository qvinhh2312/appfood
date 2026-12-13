import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ThemeFollow } from "./ThemeFollow";

export const metadata: Metadata = {
  title: "Quyền riêng tư | Ngõ Ngon",
  description: "Ngõ Ngon lưu gì, gửi gì ra ngoài, ai thấy và xoá thế nào.",
};

/** Địa chỉ liên hệ của người vận hành, ghi vào lúc dựng (deploy/.env: CONTACT). */
const CONTACT = process.env.NEXT_PUBLIC_CONTACT;

// Sửa code làm đổi việc lưu hay gửi dữ liệu thì sửa trang này trong cùng lần đó.
const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "Không đăng nhập",
    items: [
      "Giao diện sáng tối và điều bạn tự kể ở mục Sở thích được lưu trong trình duyệt của bạn.",
      "Bạn đồng ý cho ghi nhớ gu thì máy chủ lưu quán bạn thích, không thích và ghi chú, gắn với một mã máy đã băm. Giờ bạn bấm thích và giờ cho quán vào danh sách cũng được lưu, chỉ bạn xem. Xoá được ở mục Gu. Dấu khác ngoài các mục đó tự xoá sau 180 ngày không đụng tới, hoặc bạn xoá ngay ở mục Sở thích. Tắt Gợi ý theo gu của mình ở đó thì kết quả không xếp theo gu và trợ lý không nhận điều bạn khai; riêng quán bạn bấm không thích vẫn không được gợi ý lại, nên mã máy vẫn đi kèm câu tìm.",
      "Câu bạn hỏi trợ lý, câu trả lời và điều bạn kể kèm theo được lưu trên máy chủ, không gắn với tên bạn, và tự xoá sau khoảng 180 ngày.",
      "Hỏi tiếp sau khi chat vừa liệt kê vài nơi (cây xăng, hiệu thuốc…) thì tên loại, địa chỉ và giờ mở của tối đa 8 nơi đó được gửi kèm cho trợ lý (dịch vụ AI bên ngoài); khoảng cách và vị trí của bạn thì không.",
    ],
  },
  {
    title: "Khi có tài khoản",
    items: [
      "Email, mật khẩu đã băm (hoặc mã tài khoản Google), tên, năm sinh, và những gì bạn tự khai thêm: giới tính, sở thích, nhu cầu.",
      "Quán thích, không thích, ghi chú, danh sách bạn đặt tên, đánh giá bạn bấm hữu ích, người bạn theo dõi và người bạn đã chặn.",
      "Đánh giá và ảnh bạn gửi. Ảnh được ghi lại không còn thông tin vị trí chụp.",
      "Quán bạn thêm vì bản đồ chưa có: tên, chỗ quán đứng bạn chọn trên bản đồ, nhập tay hoặc lấy từ vị trí của bạn lúc bấm, địa chỉ, giờ mở, loại nơi (nếu bạn tự ghi loại khác), điều quán hợp với ai (tự ghi nếu loại khác), các tiêu chí bạn tick Tốt hay Không tốt, sao, lời đánh giá, ảnh và cách liên lạc nếu bạn để lại (không bắt buộc; chỉ người quản trị thấy, để hỏi lại khi cần, không hiện trên bản đồ). Chúng chờ người quản trị duyệt; chưa duyệt thì chỉ bạn và người quản trị thấy, và bạn sửa được ở mục Đánh giá, phần Phiếu đã gửi. Bạn thêm tối đa 5 quán mỗi ngày.",
      "Lịch sử hỏi trợ lý, giữ khoảng 180 ngày, xoá từng cuộc được. Vùng đã tìm trong lịch sử được làm tròn khoảng 100 m.",
      "Chỉ nhận người từ 16 tuổi.",
    ],
  },
  {
    title: "Ai thấy gì",
    items: [
      "Đánh giá được duyệt thì ai cũng đọc được, kèm tên hiển thị và ảnh, dù hồ sơ của bạn kín.",
      "Hồ sơ mặc định kín. Bạn tự bật công khai thì người khác xem được tên, đánh giá đã duyệt, quán ruột (quán bạn chấm cao) và cách bạn chấm sao. Quán thích, không thích, ghi chú và lịch sử hỏi không bao giờ hiện, ở hồ sơ, trang quán hay bảng xếp hạng.",
      "Danh sách mặc định riêng tư. Bạn tạo link chia sẻ thì ai có link đều xem được tên bạn, tên danh sách và các quán trong đó, không cần đăng nhập, dù hồ sơ của bạn kín. Ghi chú không đi kèm. Tắt link thì link cũ không mở được nữa.",
      "Bấm hữu ích ở một đánh giá thì người khác chỉ thấy tổng số lượt, không thấy ai bấm.",
      "Mức hợp gu giữa bạn và một hồ sơ công khai được tính từ đánh giá đã duyệt của hai bên ở cùng quán; chỉ người đang xem thấy con số giữa họ và hồ sơ đó. Bật công khai thì người khác cũng thấy được họ hợp gu với bạn bao nhiêu.",
      "Quán bạn thêm được duyệt thì thành quán trên bản đồ, kèm đánh giá của bạn (tên hiển thị và ảnh), ai cũng thấy. Bị từ chối thì ảnh bị xoá hẳn. Khi bạn bấm lưu, máy chủ đối chiếu tên và chỗ bạn chọn với quán đã có trong vòng 50 m; bạn xác nhận cùng quán thì đánh giá của bạn đi vào quán đó.",
      "Người quản trị đọc đánh giá, quán bạn thêm và ảnh để duyệt. Khi xử lý báo cáo, họ có thể gỡ đánh giá, chuyển hồ sơ của bạn về kín và tắt các link danh sách.",
    ],
  },
  {
    title: "Báo cáo và chặn",
    items: [
      "Báo sai thông tin quán, báo cáo đánh giá, danh sách hay người dùng: máy chủ lưu lý do, điều bạn kể thêm và địa chỉ mạng đã băm, gắn với tài khoản nếu bạn đang đăng nhập. Chỉ người quản trị đọc; người bị báo cáo không biết ai gửi.",
      "Báo cáo đã xử lý được xoá sau khoảng 180 ngày.",
      "Bạn chặn ai thì người đó không được thông báo.",
    ],
  },
  {
    title: "Vị trí",
    items: [
      "Lần đầu mở app, trình duyệt hỏi quyền vị trí một lần để màn đầu bày quán quanh bạn; từ chối cũng dùng được, và sau đó app chỉ hỏi khi bạn bấm một nút cần vị trí. Toạ độ được gửi về máy chủ để tìm quán quanh đó; nhật ký máy chủ chỉ giữ toạ độ làm tròn khoảng 1 km.",
      "Khi gửi đánh giá và tick “Mình đang ở quán”, toạ độ chỉ dùng để so khoảng cách rồi bỏ.",
      "Đo km từ chỗ bạn đi: chọn “vị trí của tôi” thì đo ngay trên máy; gõ địa chỉ thì chữ bạn gõ được gửi tới máy chủ để tìm chỗ. App không lưu điểm đi vào tài khoản, tải lại trang là hết.",
    ],
  },
  {
    title: "Gửi ra dịch vụ bên ngoài",
    items: [
      "Trợ lý dùng AI bên ngoài (Claude, gọi trực tiếp hoặc qua OpenRouter): câu bạn hỏi, giờ, vùng đang tìm, nhóm tuổi, giới tính, sở thích, nhu cầu và điều bạn tự kể thêm. Bạn bật ghi nhớ gu thì cả lý do gợi ý theo gu đó.",
      "Chữ trong đánh giá được duyệt được gửi tới AI đó để chấm từng tiêu chí. Đừng ghi thông tin riêng vào đánh giá.",
      "Tìm địa chỉ dùng Goong: máy chủ gửi chữ bạn tìm hoặc toạ độ cần đọc tên.",
      "Chỉ đường dùng máy chủ Valhalla của OpenStreetMap: máy chủ gửi điểm đi và điểm đến.",
      "Nền bản đồ tải thẳng từ OpenFreeMap vào trình duyệt, nên dịch vụ đó thấy địa chỉ mạng của bạn và vùng bạn đang xem.",
      "Đăng nhập bằng Google (nếu bạn chọn) tải mã của Google, nên Google biết bạn đăng nhập vào đây.",
      "Địa chỉ trang kết thúc bằng trycloudflare.com thì bạn đang xem bản thử chạy trên máy của người làm app, đi qua đường hầm của Cloudflare: Cloudflare thấy địa chỉ mạng của bạn và dữ liệu bạn gửi, nhận.",
    ],
  },
  {
    title: "Lượt tìm",
    items: [
      "Mỗi lượt tìm được ghi lại để đo app có giúp được không: câu bạn gõ hoặc điều đã tick, vùng tìm làm tròn khoảng 100 m, các quán đã hiện và bạn mở, thích, không thích, chia sẻ hay chỉ đường tới quán nào trong đó. Đừng gõ thông tin riêng vào ô tìm.",
      "Chỉ khi bạn đăng nhập hoặc đã đồng ý ghi nhớ gu thì lượt tìm mới gắn với mã máy đã băm; còn lại không gắn với ai.",
      "Tự xoá sau 180 ngày. Xoá gu hoặc xoá tài khoản thì phần gắn với bạn bị xoá ngay.",
    ],
  },
  {
    title: "Chống lạm dụng và số đếm",
    items: [
      "Địa chỉ mạng (IP) chỉ được lưu ở dạng đã băm, để giới hạn số lượt và phát hiện nhiều đánh giá gửi từ một chỗ.",
      "Lượt xem quán và hỏi đường được đếm gộp theo quán, không gắn với người nào.",
    ],
  },
  {
    title: "Xoá",
    items: [
      "Xoá tài khoản ở mục Mật khẩu và bảo mật: quán thích và không thích, ghi chú, trò chuyện, đánh giá, quán bạn thêm còn chờ duyệt, ảnh, lượt bấm hữu ích, báo cáo bạn đã gửi và danh sách chặn bị xoá theo.",
      "Bản sao lưu để phòng hỏng máy chủ còn giữ dữ liệu cũ cho tới khi bị bản mới đẩy ra (giữ 14 bản gần nhất).",
    ],
  },
];

export default function Page() {
  return (
    <main className="h-dvh overflow-y-auto bg-background text-foreground">
      <ThemeFollow />
      <article className="mx-auto max-w-xl space-y-6 px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <Link href="/" className="inline-flex h-11 items-center gap-2 text-base font-semibold text-link">
          <ArrowLeft aria-hidden className="size-5" /> Về bản đồ
        </Link>
        <header className="space-y-2">
          <h1 className="font-heading text-2xl leading-snug font-bold">Quyền riêng tư</h1>
          <p className="text-base text-pretty">Ngõ Ngon đang chạy thử. Trang này nói thật app lưu gì, gửi gì ra ngoài, ai thấy và bạn xoá thế nào.</p>
          <p className="text-sm text-muted-foreground">Cập nhật ngày 13/12/2026.</p>
        </header>
        {SECTIONS.map((section) => (
          <section key={section.title} className="space-y-2">
            <h2 className="font-heading text-xl leading-snug font-semibold">{section.title}</h2>
            <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-pretty marker:text-muted-foreground">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <section className="space-y-2">
          <h2 className="font-heading text-xl leading-snug font-semibold">Liên hệ</h2>
          <p className="text-base break-words">{CONTACT ? `Muốn hỏi hay yêu cầu xoá dữ liệu: ${CONTACT}` : "Bản này chưa ghi địa chỉ liên hệ."}</p>
        </section>
      </article>
    </main>
  );
}
