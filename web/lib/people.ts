/** Theo dõi gu của nhau: hồ sơ công khai, bảng tin và ai từng tới một quán. */
import { call } from "./account.ts";
import type { Category, Place } from "./api.ts";

export type Did = "review" | "been" | "save";
export type PersonRef = { id: string; name: string };
export type Visitor = PersonRef & { did: Did; rating: number | null; followed: boolean };
export type PlacePeople = { want: number; been: number; reviews: number; average: number | null; good: number; poor: number; people: Visitor[] };
export type PersonCard = PersonRef & { reviews: number; been: number; shared: number; following: boolean };
export type Activity = {
  person: PersonRef;
  did: Did;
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
  want_count: number;
  been_count: number;
  review_count: number;
  /** Số đánh giá ở 0,5 tới 5 sao. */
  histogram: number[];
  favourites: Place[];
  want: Place[];
  been: Place[];
  reviews: Activity[];
};
export type FollowedPlace = { place: Place; who: PersonRef; did: Did };

export const DID: Record<Did, string> = { review: "đã chấm", been: "đã đi", save: "muốn đi" };

export const placePeople = (id: string) => call<PlacePeople>(`/places/${encodeURIComponent(id)}/people`);
export const discover = () => call<PersonCard[]>("/people");
export const personProfile = (id: string) => call<PersonProfile>(`/people/${encodeURIComponent(id)}`);
export const follow = (id: string, on: boolean) => call<void>(`/people/${encodeURIComponent(id)}/follow`, on ? "PUT" : "DELETE");
export const feed = () => call<Activity[]>("/feed");
export const followedPlaces = () => call<FollowedPlace[]>("/feed/places");
