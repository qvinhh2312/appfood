/** DỮ LIỆU MẪU để dựng giao diện: tên quán, số sao và lượt đánh giá đều bịa ra. */
import type { Spot } from "./explore.ts";

const spot = (
  id: string,
  name: string,
  kind: Spot["kind"],
  lat: number,
  lng: number,
  address: string,
  rating: number | null,
  reviews: number,
  hours: string | null,
  price: string | null,
  tags: string[],
): Spot => ({
  id,
  name,
  kind,
  lat,
  lng,
  district: "Cầu Giấy",
  address,
  rating,
  reviews,
  hours,
  isOpen: hours === null ? null : true,
  price,
  tags,
});

export const SAMPLE: Spot[] = [
  spot("lau", "Lẩu Nhà Mận", "restaurant", 21.0388, 105.7902, "Ngõ 82 Trần Thái Tông", 4.7, 412,
    "10:00 đến 23:00", "150k đến 250k một người", ["Lẩu", "Nhóm 3 đến 5", "Trên 150k", "Ấm cúng"]),
  spot("pho", "Phở Gió Mùa", "restaurant", 21.0362, 105.7838, "Phố Xuân Thủy", 4.6, 689,
    "06:00 đến 22:00", "45k đến 65k một bát", ["Phở", "Một mình", "50k đến 150k", "Vỉa hè"]),
  spot("bun", "Bún Chả Sân Sau", "restaurant", 21.0311, 105.7917, "Phố Duy Tân", 4.4, 238,
    "10:30 đến 14:30", "40k đến 60k một suất", ["Bún chả", "Hai người", "Dưới 50k", "Vỉa hè"]),
  spot("com", "Cơm Tấm Hạt Dẻo", "restaurant", 21.0297, 105.7842, "Phố Trần Quốc Vượng", 4.2, 97,
    "10:00 đến 21:00", "40k đến 70k một đĩa", ["Cơm tấm", "Một mình", "Dưới 50k", "Máy lạnh"]),
  spot("oc", "Ốc Hẻm Trăng", "restaurant", 21.0421, 105.7966, "Phố Nghĩa Tân", 4.9, 12,
    null, null, ["Ốc", "Nhóm 3 đến 5", "Vỉa hè"]),
  // Ba quán cafe sát nhau để thử cách hiện vùng đông.
  spot("gac", "Cà phê Gác Xép", "cafe", 21.0346, 105.7879, "Trần Thái Tông", 4.8, 356,
    "07:30 đến 23:00", "35k đến 55k một ly", ["Ngồi học", "Yên tĩnh", "Nhiều ổ cắm"]),
  spot("labang", "Tiệm Trà Lá Bàng", "cafe", 21.0344, 105.7882, "Trần Thái Tông", 4.3, 154,
    "08:00 đến 22:30", "30k đến 50k một ly", ["Tụ tập", "Sân vườn", "Chỗ để xe"]),
  spot("hien", "Cà phê Mái Hiên", "cafe", 21.0348, 105.7885, "Trần Thái Tông", 4.5, 78,
    "07:00 đến 00:00", "25k đến 45k một ly", ["Hẹn hò", "Sôi động", "Mở khuya"]),
  spot("xang", "Trạm xăng Mẫu Phạm Hùng", "fuel", 21.0286, 105.7795, "Đường Phạm Hùng", 3.9, 41,
    "Cả ngày", null, []),
  spot("thuoc", "Hiệu thuốc An Nhiên", "pharmacy", 21.0401, 105.7829, "Phố Phan Văn Trường", null, 0,
    "07:00 đến 22:00", null, []),
];
