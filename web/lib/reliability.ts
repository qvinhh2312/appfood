/** Giờ mở cửa của một nơi tin được tới đâu, nói bằng đúng những gì dữ liệu có. */
export const SOURCE_NAMES: Record<string, string> = { osm: "OpenStreetMap", overture: "Overture Maps", manual: "Nhập tay" };
const HOW = { seen: "đến tận nơi", asked: "hỏi quán", sign: "xem biển", remote: "tra từ xa" } as const;

type Facts = {
  is_open: boolean | null;
  opening_hours: string | null;
  verified_at?: string | null;
  verify_source?: keyof typeof HOW | null;
};

export function openingNote(place: Facts) {
  const day = place.verified_at ? new Date(place.verified_at).toLocaleDateString("vi-VN") : null;
  const checked = day ? `Người quản trị kiểm ngày ${day}${place.verify_source ? ` (${HOW[place.verify_source]})` : ""}` : "Chưa có người kiểm";
  const hours = !place.opening_hours ? "Chưa có" : place.opening_hours.trim() === "24/7" ? "Cả ngày, mọi ngày (24/7)" : place.opening_hours;
  const verdict =
    place.is_open === null
      ? "Chưa biết có đang mở không"
      : place.is_open
        ? day ? "Đang mở theo giờ đã kiểm" : "Đang mở theo giờ ghi, nhưng chưa chắc"
        : "Đang đóng theo giờ ghi";
  const advice =
    place.is_open === null
      ? "Dữ liệu không có giờ mở cửa đọc được. Đừng đi xa chỉ để thử, nên chọn nơi ghi đang mở."
      : place.is_open
        ? day ? "Tin được hơn các nơi chưa kiểm, dù giờ có thể đã đổi sau ngày kiểm." : "Giờ lấy từ nguồn mở và chưa ai kiểm. Đi xa hay đi đêm thì tính sẵn một nơi dự phòng."
        : "Nên chọn nơi khác.";
  return { verdict, advice, checked, hours };
}
