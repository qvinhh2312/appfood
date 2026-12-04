/** Câu hỏi mẫu, chọn theo sở thích đã khai. Chỉ là câu để chạm, không phải gợi ý quán. */
const BY_LIKE: Record<string, string> = {
  nhau: "Tối nay lai rai với mấy đứa bạn, quanh Cầu Giấy",
  do_an_ngon: "Quán ăn ngon là chính, không cần trang trí",
  binh_dan: "Ăn tối ngon mà giá mềm quanh Cầu Giấy",
  an_cay: "Thèm đồ cay, tối nay ăn gì ở Đống Đa?",
  chay: "Quán chay quanh Hoàn Kiếm",
  do_ngot: "Cafe có bánh ngọt ngồi buổi chiều",
  chup_anh: "Cafe chụp ảnh đẹp ở Hoàn Kiếm",
  yen_tinh: "Cafe yên tĩnh ngồi một mình",
  soi_dong: "Chỗ sôi động đi cùng nhóm tối nay",
  ngoai_troi: "Chỗ ngồi ngoài trời mát mẻ",
  sang_trong: "Quán chỉn chu để mời khách",
  lam_viec: "Cafe ngồi làm việc, wifi mạnh",
};

export const EXAMPLES = ["Cafe rooftop ở hồ Gươm, bán kính 1km", "Tối nay đi ăn lẩu quanh Cầu Giấy", "Cafe yên tĩnh ngồi làm việc"];

export function examplesFor(likes: string[]): string[] {
  const mine = likes.flatMap((like) => BY_LIKE[like] ?? []);
  return [...new Set([...mine, ...EXAMPLES])].slice(0, 3);
}
