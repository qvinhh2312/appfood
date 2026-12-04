/** Theo dõi gu của nhau: hồ sơ công khai, bảng tin và đánh giá của họ. */
import { call } from "./account.ts";
import type { Category, Place } from "./api.ts";

export type PersonRef = { id: string; name: string };
/** Mức hợp gu tính từ các quán cả hai cùng đánh giá; null khi chưa đủ ba quán. */
export type TasteMatch = { percent: number; shared: number };
export type PersonCard = PersonRef & { reviews: number; shared: number; following: boolean; taste: TasteMatch | null };
export type Activity = {
  person: PersonRef;
  place_id: string;
  place_name: string;
  category: Category;
  rating: number | null;
  text: string | null;
  photos: string[];
  at: string;
};
export type PersonProfile = PersonRef & {
  me: boolean;
  public: boolean;
  following: boolean;
  followers: number;
  follows: number;
  review_count: number;
  /** Số đánh giá ở 0,5 tới 5 sao. */
  histogram: number[];
  favourites: Place[];
  reviews: Activity[];
  taste: TasteMatch | null;
};
export type FollowedPlace = { place: Place; who: PersonRef };

export const discover = () => call<PersonCard[]>("/people");
export const personProfile = (id: string) => call<PersonProfile>(`/people/${encodeURIComponent(id)}`);
export const follow = (id: string, on: boolean) => call<void>(`/people/${encodeURIComponent(id)}/follow`, on ? "PUT" : "DELETE");
export const feed = () => call<Activity[]>("/feed");
export const followedPlaces = () => call<FollowedPlace[]>("/feed/places");
