# Thiết kế hệ thống App Food Review (AI Agent gợi ý địa điểm)

Dec 2, 2026 · @vinh

## 1. Bối cảnh

Gen Y và Gen Z (15 đến 40 tuổi) quyết định đi ăn, đi cafe, đi chơi gần như hoàn toàn qua điện thoại, nhưng phải ghép thông tin từ 4 đến 5 nguồn khác nhau mới ra một quyết định.

- **Google Maps**: nguồn dữ liệu địa điểm đầy đủ nhất (giờ mở cửa, vị trí, rating), nhưng review ngắn, nhiều review mua, không biết quán có hợp "gu" mình không.
- **TikTok, Instagram, Threads**: nơi gen Z phát hiện quán mới, nhưng phần lớn là quảng cáo trá hình (KOL/KOC được trả tiền), khó tìm lại, không có vị trí chính xác.
- **Nhóm Facebook** (review ăn uống theo khu vực, "phốt" khách sạn): thông tin thật hơn nhưng trôi rất nhanh, không tìm kiếm được.
- **Foody, ShopeeFood, GrabFood**: mạnh về giao hàng, yếu về trải nghiệm tại chỗ (chỗ ngồi đẹp, yên tĩnh hay vui).

Thói quen chung: người dùng không tìm "quán phở gần nhất" mà tìm theo **ngữ cảnh** ("tối nay 4 đứa bạn, ngân sách 200k/người, muốn chỗ ồn ào vui vẻ rồi đi cafe ngồi lâu"). Không công cụ nào hiện nay hiểu được câu hỏi kiểu này và trả lời bằng một lịch trình cụ thể.

## 2. Vấn đề

Người dùng mất 15 đến 30 phút lướt nhiều app mà vẫn có thể chọn sai, vì dữ liệu không đáng tin và không ai ghép nó thành một kế hoạch cho đúng họ.

| # | Vấn đề | Hệ quả với người dùng |
| --- | --- | --- |
| P1 | Review ảo, review mua, seeding của KOC, spam đánh giá 1 sao từ đối thủ | Rating 4.8 nhưng đến nơi thất vọng; mất niềm tin vào mọi nền tảng |
| P2 | Thông tin phân mảnh trên Maps, TikTok, Facebook | Tốn thời gian, không so sánh được các lựa chọn |
| P3 | Không cá nhân hoá theo ngữ cảnh (nhóm hay một mình, hẹn hò hay tụ tập, ngân sách, gu) | Gợi ý chung chung, bỏ lỡ chỗ phù hợp hơn ở gần |
| P4 | Không có công cụ xếp lịch trình theo khung giờ rảnh (ví dụ 16h đến 22h) | Phải tự tính thời gian di chuyển, giờ đóng cửa, thứ tự điểm đến |
| P5 | Dữ liệu vận hành sai: giờ mở cửa, quán đã đóng, vị trí ghim lệch | Đến nơi quán đóng; tối muộn không biết trạm xăng, hiệu thuốc nào còn mở |
| P6 | Bản đồ không biết đường đang thi công, ngập, cấm theo giờ ở Việt Nam | Đi vào đường cụt, trễ lịch |
| P7 | Rủi ro an toàn ít được nói tới (khách sạn bẩn, "phốt" lừa đảo, quán chặt chém) | Thông tin "phốt" nằm rải rác trong nhóm kín, khó tra |

Vấn đề gốc là **niềm tin** (P1, P5, P7) và **ngữ cảnh** (P3, P4). Nếu app gợi ý nhanh nhưng dữ liệu sai, người dùng sẽ rời đi sau lần đầu; vì vậy chất lượng dữ liệu phải được thiết kế trước tính năng AI.

## 3. Giải pháp và phạm vi MVP

Một trợ lý AI dạng chat hiểu ngữ cảnh của người dùng, chỉ gợi ý từ dữ liệu đã được làm sạch và chấm điểm tin cậy, và trả về kết quả dưới dạng danh sách địa điểm hoặc lịch trình có bản đồ.

**Nguyên tắc thiết kế (để tránh lỗ hổng về sau)**

1. Agent không bao giờ tự bịa địa điểm: mọi quán trong câu trả lời phải lấy từ database qua tool, có `place_id` thật. LLM chỉ chọn, sắp xếp và giải thích.
2. Mỗi địa điểm có **điểm tin cậy** riêng (độ mới dữ liệu, tỉ lệ review nghi ảo) hiển thị cho người dùng, không chỉ rating.
3. Thông tin có rủi ro cao (giờ mở cửa của trạm xăng, hiệu thuốc lúc nửa đêm) luôn kèm thời điểm cập nhật và nút "báo sai".
4. Dữ liệu cá nhân thu thập tối thiểu; người dùng dưới 18 tuổi không thấy bar, pub, nightlife.

**Persona chính**

| Persona | Tuổi | Nhu cầu điển hình |
| --- | --- | --- |
| Học sinh, sinh viên | 15 đến 22 | Quán rẻ, ngồi lâu học bài, chỗ check-in đẹp, ăn vặt theo nhóm |
| Người đi làm trẻ | 23 đến 32 | Cafe làm việc, hẹn hò, ăn tối với đồng nghiệp, nightlife cuối tuần |
| Người trưởng thành, gia đình trẻ | 32 đến 40 | Nhà hàng tiếp khách, chỗ có chỗ đậu xe, đi du lịch, khách sạn sạch |
|  |  |  |
|  |  |  |

**MVP (phiên bản đầu, khoảng 3 tháng)**: 1 thành phố (đề xuất TP.HCM hoặc Hà Nội), 4 nhóm địa điểm ưu tiên.

- [ ] Onboarding: chọn độ tuổi, giới tính (tuỳ chọn), gu, ngân sách, đi nhóm hay một mình, phong cách (yên tĩnh, vui, sang trọng)
- [ ] Chat với agent: hỏi tự nhiên bằng tiếng Việt, trả về thẻ địa điểm có bản đồ
- [ ] Tóm tắt review: điểm mạnh, điểm yếu, "phốt" nếu có, tỉ lệ review nghi ảo
- [ ] Lịch trình theo khung giờ: ví dụ 16h đến 22h, gồm ăn, cafe, đi chơi, thời gian di chuyển
- [ ] Tìm "đang mở cửa gần tôi": cafe, quán ăn, trạm xăng, hiệu thuốc, cửa hàng tiện lợi
- [ ] Lưu yêu thích, lịch sử tìm kiếm, ghi chú, đánh giá của riêng người dùng
- [ ] Người dùng báo sai vị trí, giờ mở cửa, quán đã đóng

**Để sau MVP**: khách sạn và "phốt" khách sạn (cần nguồn dữ liệu riêng), lịch trình du lịch nhiều ngày ở thành phố khác, cảnh báo đường thi công theo thời gian thực (giai đoạn 1 dùng traffic của nhà cung cấp bản đồ), người dùng đóng góp quán mới có kiểm duyệt, app di động native.

## 4. Tech stack đề xuất

Đề xuất chính: Next.js + FastAPI + PostgreSQL (PostGIS, pgvector) + Redis. Một database duy nhất xử lý được cả truy vấn địa lý, tìm kiếm ngữ nghĩa và dữ liệu người dùng, nên MVP không cần thêm hệ thống riêng.

| Lớp | Lựa chọn | Lý do |
| --- | --- | --- |
| Frontend | Next.js (App Router) + TypeScript, Tailwind CSS, shadcn/ui, TanStack Query | SSR cho trang địa điểm (SEO), stream câu trả lời của agent; làm PWA trước, app native sau |
| Bản đồ hiển thị | Google Maps JavaScript API nếu dùng dữ liệu Google Places; hoặc MapLibre GL + Goong / OSM nếu dùng dữ liệu tự xây | Điều khoản Google bắt buộc hiển thị dữ liệu Places trên bản đồ Google (xem mục 9) |
| Backend API | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (async), Alembic | Async tốt cho gọi LLM và API bản đồ; Pydantic kiểm soát chặt input và output của tool |
| Agent | Claude API với tool calling (Claude Sonnet cho hội thoại và lập lịch trình, Claude Haiku cho phân loại review hàng loạt); điều phối bằng LangGraph hoặc vòng lặp tool tự viết | Tiếng Việt tốt, tool calling ổn định; tách model rẻ cho tác vụ khối lượng lớn |
| Job nền | Celery hoặc Arq + Redis, lịch chạy bằng Celery Beat | Đồng bộ dữ liệu địa điểm, chấm review, tính lại điểm tin cậy |
| Database | PostgreSQL 16 + PostGIS + pgvector + unaccent | PostGIS cho "gần tôi, đang mở"; pgvector cho tìm theo gu ("quán yên tĩnh có cây xanh"); unaccent cho tiếng Việt không dấu |
| Cache, giới hạn tần suất | Redis | Cache kết quả API bản đồ, rate limit theo người dùng, session chat |
| Định tuyến | Google Routes API (có giao thông thực) cho MVP; Valhalla tự host trên dữ liệu OSM Việt Nam ở giai đoạn 2 | Valhalla hỗ trợ né vùng (exclude polygons) để tránh đường thi công, Google Routes thì không |
| Lưu ảnh | Cloudflare R2 hoặc S3 + CDN | Ảnh review của người dùng |
| Xác thực | Auth.js (NextAuth) hoặc Supabase Auth; đăng nhập Google, Zalo, số điện thoại | Có sẵn OAuth, JWT; Zalo phổ biến với người dùng Việt |
| Hạ tầng | Vercel cho FE; Docker trên Cloud Run, Fly.io hoặc VPS vùng Singapore cho BE; Postgres managed (Neon, Supabase, RDS) | Độ trễ thấp tới Việt Nam, chi phí MVP thấp |
| Quan sát | Sentry (lỗi), Langfuse (trace và chi phí LLM), PostHog (hành vi người dùng) | Biết agent trả lời sai ở đâu và tốn bao nhiêu tiền mỗi cuộc chat |
| CI/CD | GitHub Actions: lint, test, build Docker, migrate DB | Repo `qvinhh2312/appfood` |

Đã cân nhắc nhưng chưa cần ở MVP: Elasticsearch/OpenSearch (Postgres full-text đủ dùng dưới khoảng vài trăm nghìn địa điểm), Neo4j, kiến trúc microservices. Nên bắt đầu là một monolith FastAPI chia module rõ ràng, tách service khi có tải thật.

## 5. Kiến trúc hệ thống

MVP là một monolith FastAPI chia module, với agent đứng giữa người dùng và dữ liệu: agent quyết định gọi tool nào, còn mọi con số (giờ mở cửa, khoảng cách, rating) đều do code và database trả về.

```mermaid
flowchart TD
  web["Web / PWA (Next.js)<br/>Chat, bản đồ, lịch trình, yêu thích, báo sai"] --> api["FastAPI backend<br/>Xác thực, rate limit, kiểm tra quyền, giới hạn tuổi"]
  api --> agent["Agent điều phối (tool calling)<br/>Chỉ trả địa điểm có place_id thật trong DB"]
  agent --> svc["Place search · Planner lịch trình · Review service<br/>Lọc đang mở, xếp hạng theo gu và độ tin cậy, tối ưu tuyến"]
  svc --> data[("PostgreSQL (PostGIS, pgvector) · Redis<br/>Địa điểm, review, người dùng, lịch trình, cache")]
  jobs["Job nền (Celery + Redis)<br/>Đồng bộ địa điểm, lọc review ảo, sinh tóm tắt"] -->|ghi điểm tin cậy, tóm tắt| data
  agent --> llm["Claude API<br/>Hội thoại, lập kế hoạch"]
  svc --> routes["Routes API / Valhalla<br/>Thời gian đi, giao thông"]
  jobs --> places["Goong, OSM<br/>Dữ liệu địa điểm ban đầu"]
```

Đường đọc dữ liệu (chat, tìm kiếm) đi từ trên xuống; đường ghi dữ liệu nặng (đồng bộ, lọc review, tóm tắt) chạy nền và không làm chậm câu trả lời.

**Tool của agent** (mỗi tool là một hàm Python có schema Pydantic, agent không truy cập DB trực tiếp)

| Tool | Việc nó làm |
| --- | --- |
| `search_places` | Tìm theo vị trí, bán kính, loại, đang mở, giá, tag gu; có lọc theo tuổi |
| `semantic_search` | Tìm theo mô tả tự do ("quán yên tĩnh có cây xanh") bằng pgvector |
| `get_place_detail` | Giờ mở cửa, địa chỉ, ảnh, điểm tin cậy |
| `get_review_summary` | Ưu, nhược điểm, "phốt", tỉ lệ review nghi ảo (đã sinh sẵn) |
| `plan_itinerary` | Gọi planner với khung giờ, khu vực, phương tiện, chuỗi hoạt động |
| `get_route` | Lộ trình và thời gian đi giữa 2 điểm, kèm cảnh báo đường |
| `get_user_profile`, `save_favorite`, `add_note` | Đọc sở thích, lưu yêu thích và ghi chú của chính người dùng đang đăng nhập |

**Luồng một câu hỏi**: người dùng gửi tin nhắn → backend gắn hồ sơ sở thích và vị trí → agent gọi 1 đến 4 tool → bước kiểm tra đầu ra loại mọi địa điểm không có trong DB → stream câu trả lời và thẻ địa điểm về web. Giới hạn tối đa 6 lượt tool mỗi câu hỏi để kiểm soát chi phí và độ trễ.

## 6. Mô hình dữ liệu

Dữ liệu chia làm 3 vùng có quyền truy cập khác nhau: dữ liệu địa điểm (công khai), dữ liệu người dùng (riêng tư, mã hoá trường nhạy cảm) và dữ liệu vận hành (chỉ hệ thống đọc).

| Bảng | Trường chính | Ghi chú |
| --- | --- | --- |
| `places` | id, google\_place\_id, name, category, sub\_tags, geom (PostGIS Point), address, price\_level, opening\_hours (JSON), status (open, closed\_temp, closed\_perm), trust\_score, data\_updated\_at | Nguồn sự thật cho agent; không lưu nội dung Google ngoài phạm vi điều khoản cho phép |
| `place_attributes` | place\_id, key, value, source, confidence | Ví dụ: wifi, ổ cắm, chỗ đậu xe máy, view đẹp, yên tĩnh, phù hợp hẹn hò, mở 24h |
| `place_embeddings` | place\_id, embedding (vector), text\_digest | Mô tả "vibe" tổng hợp, dùng cho tìm kiếm theo gu |
| `reviews` | id, place\_id, source (app, google, partner), author\_hash, rating, text, photos, created\_at | Review từ nguồn ngoài chỉ lưu khi được phép |
| `review_signals` | review\_id, spam\_score, fake\_score, sentiment, aspects (JSON), flags, model\_version | Kết quả lọc review ảo, có version để chấm lại |
| `place_summaries` | place\_id, pros, cons, warnings ("phốt"), fake\_ratio, generated\_at, model\_version | Tóm tắt agent hiển thị; sinh lại khi có review mới |
| `users` | id, auth\_provider, birth\_year, age\_band, gender (tuỳ chọn), created\_at, deleted\_at | Lưu năm sinh, không lưu ngày sinh đầy đủ |
| `user_preferences` | user\_id, budget, group\_style, vibe\_tags, diet, dislikes | Người dùng xem và sửa được |
| `favorites`, `user_notes` | user\_id, place\_id, note, list\_name | Danh sách yêu thích, ghi chú riêng |
| `search_history` | user\_id, query, filters, created\_at | Tự xoá sau 180 ngày; người dùng tắt được |
| `conversations`, `messages` | id, user\_id, role, content, tool\_calls, tokens, cost | Lịch sử chat; phục vụ debug và đo chi phí |
| `itineraries`, `itinerary_stops` | user\_id, window\_start, window\_end, stops (place\_id, arrive\_at, leave\_at, travel\_mode) | Lịch trình đã lưu |
| `place_reports` | user\_id, place\_id, type (wrong\_location, closed, wrong\_hours, scam), payload, status | Đóng góp của người dùng, qua kiểm duyệt |
| `road_incidents` | id, geom (Polygon), type (construction, flood, closure), valid\_from, valid\_to, source, confirmations | Dữ liệu để định tuyến né đường |
| `imports` | user\_id, source (google\_takeout), file\_ref, status | Nhập danh sách địa điểm đã ghim từ Google Takeout |

## 7. Pipeline dữ liệu và lọc review ảo

Nguồn review là lỗ hổng lớn nhất của ý tưởng: Google Places API chỉ trả tối đa 5 review mỗi địa điểm và điều khoản cấm cào (scrape) hoặc lưu trữ lâu dài nội dung Google. Vì vậy app phải tự xây kho review của riêng mình.

**Nguồn dữ liệu hợp lệ, theo thứ tự ưu tiên**

1. Google Places API (New): danh sách địa điểm, giờ mở cửa, rating, tối đa 5 review; chỉ lưu lâu dài `place_id`, gọi lại API khi hiển thị (có cache ngắn hạn theo điều khoản).
2. Danh sách đã ghim của chính người dùng: người dùng xuất từ Google Takeout (Saved / Maps) rồi tải lên app; đây là cách hợp lệ để "lấy các quán được ghim".
3. OpenStreetMap: dữ liệu mở cho trạm xăng, hiệu thuốc, cửa hàng tiện lợi, được phép lưu và chỉnh sửa (giấy phép ODbL, phải ghi nguồn).
4. Review của người dùng app: nguồn chính lâu dài, có ảnh, có xác minh vị trí.
5. Đối tác: chuỗi cafe, nhà hàng, cẩm nang địa phương ký thỏa thuận chia sẻ dữ liệu.

Không dùng: cào Google Maps, TikTok, Facebook. Vi phạm điều khoản, dễ bị khoá API key và bị kiện, và dữ liệu cào về cũng không được phép hiển thị.

**Lọc review ảo và spam: 3 lớp, chạy dạng job nền**

1. **Luật cứng (rẻ, nhanh)**: tài khoản mới tạo dưới 7 ngày; nhiều review trong vài phút; review không có GPS gần quán; nội dung trùng lặp gần giống nhau (MinHash); chứa link, số điện thoại, mã giảm giá.
2. **Tín hiệu hành vi theo nhóm**: đột biến số review 5 sao trong một tuần; nhiều tài khoản cùng thiết bị hoặc cùng IP review cùng một quán; nhóm tài khoản review cùng một tập quán (phát hiện bằng đồ thị user và quán); đột biến 1 sao (tấn công từ đối thủ).
3. **LLM phân loại (Claude Haiku, theo lô)**: đánh giá văn phong quảng cáo, nội dung chung chung không có chi tiết trải nghiệm, trích xuất khía cạnh (đồ ăn, phục vụ, không gian, giá, vệ sinh) và phát hiện "phốt" (lừa đảo, chặt chém, mất vệ sinh).

Kết quả gộp thành `fake_score` từ 0 đến 1. Review có điểm cao không bị xoá mà bị giảm trọng số khi tính rating và tóm tắt; app hiển thị "X% review bị loại vì nghi ảo". Cần một bộ khoảng 500 review gán nhãn tay để đo độ chính xác trước khi ra mắt, và cho chủ quán khiếu nại khi bị gắn "phốt" để tránh rủi ro pháp lý về phỉ báng.

**Chống gian lận trong chính app**: review phải có check-in GPS trong bán kính khoảng 150 m hoặc ảnh hóa đơn; tài khoản phải xác minh số điện thoại; trọng số review tăng theo uy tín người viết; cấm quán trả thưởng để đổi lấy review.

## 8. Lập lịch trình và bản đồ thời gian thực

Lịch trình do code tính, LLM chỉ hiểu yêu cầu và giải thích kết quả. Nếu để LLM tự xếp giờ, nó sẽ bịa thời gian di chuyển và chọn quán đã đóng cửa.

**Ví dụ: "Rảnh 16h đến 22h, 4 người, đi xe máy, muốn ăn vui rồi cafe ngồi lâu, quanh Quận 3"**

1. Agent chuyển câu hỏi thành yêu cầu có cấu trúc: khung giờ, khu vực, phương tiện, số người, chuỗi hoạt động (ăn, cafe, đi chơi), ngân sách. Thiếu thông tin quan trọng thì hỏi lại tối đa 1 câu.
2. Planner lấy ứng viên cho từng hoạt động: lọc theo bán kính, đang mở trong khung giờ dự kiến, phù hợp tuổi, xếp hạng theo độ hợp gu (vector), điểm tin cậy, giá.
3. Gọi ma trận thời gian di chuyển (Routes API hoặc Valhalla) giữa các ứng viên, theo giờ khởi hành thực tế.
4. Tối ưu tổ hợp: bài toán định tuyến có khung thời gian (dùng OR-Tools hoặc tìm kiếm vét cạn trên top 5 mỗi loại, vì số điểm dừng nhỏ). Ràng buộc: mỗi điểm còn mở lúc đến và lúc đi, thời gian lưu lại theo loại (ăn 60 đến 90 phút, cafe 90 phút), có dự phòng 10 phút giữa các chặng.
5. Trả về 2 đến 3 phương án (ví dụ "tiết kiệm", "chill", "sôi động"), mỗi phương án có timeline, bản đồ lộ trình và lý do chọn từng điểm. Người dùng đổi một điểm thì chỉ tính lại chặng liên quan.
6. Khi đang đi: app kiểm tra lại giao thông và sự cố đường trước mỗi chặng, báo nếu sẽ trễ quá 15 phút và đề xuất đổi.

**Tránh đường thi công**: Không có API công khai nào ở Việt Nam cung cấp đầy đủ dữ liệu thi công theo thời gian thực, nên cần ghép nguồn:

- Giao thông thực từ nhà cung cấp bản đồ (Google, Goong) đã phản ánh một phần đường tắc do thi công.
- Người dùng báo cáo "đường đang thi công" kèm vị trí; cần từ 3 xác nhận độc lập mới kích hoạt, tự hết hạn sau 7 ngày nếu không ai xác nhận lại.
- Admin nhập thủ công các công trình lớn (metro, cầu, rào chắn dài ngày) từ thông báo của Sở Giao thông.
- Các vùng này lưu trong `road_incidents` và truyền vào Valhalla dưới dạng vùng cấm. Giai đoạn MVP dùng Google Routes thì chỉ hiển thị cảnh báo trên bản đồ, chưa né được tự động.

**Lộ trình du lịch ở nơi khác** dùng cùng planner, chạy theo từng ngày, thêm điểm nghỉ (khách sạn) làm điểm bắt đầu và kết thúc. Chỉ nên mở khi dữ liệu thành phố đó đã đủ dày.

## 9. Rủi ro và lỗ hổng cần phòng ngừa

Ba rủi ro có thể làm dừng dự án là điều khoản Google, dữ liệu trẻ vị thành niên và chi phí API; cả ba cần quyết định trước khi viết code.

| Rủi ro | Mức | Cách phòng ngừa |
| --- | --- | --- |
| Vi phạm điều khoản Google Maps Platform (cào dữ liệu, lưu review lâu dài, hiển thị dữ liệu Places trên bản đồ khác) | Cao | Chỉ lưu `place_id`; hiển thị trên Google Map với ghi nguồn; dữ liệu tự xây tách riêng. Đọc lại điều khoản trước khi làm |
| Dữ liệu cá nhân người dùng 15 đến 17 tuổi (Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân; trẻ dưới 16 cần đồng ý của cha mẹ) | Cao | Đề xuất MVP chỉ cho người từ 16 tuổi; người dưới 18 tự động ẩn bar, pub, quán rượu, nightlife; không cá nhân hoá quảng cáo cho nhóm này. Cần luật sư xác nhận |
| Chi phí Google API và LLM tăng vọt theo số người dùng | Cao | Cache Redis; field mask khi gọi Places; giới hạn số tin nhắn mỗi ngày; tóm tắt review sinh sẵn theo lô thay vì mỗi lần chat; đặt ngân sách cảnh báo trên Google Cloud |
| Agent bịa địa điểm hoặc thông tin (hallucination) | Cao | Mọi địa điểm phải đi qua tool; kiểm tra đầu ra: `place_id` không có trong DB thì loại; giờ mở cửa lấy từ DB, không từ LLM |
| Prompt injection qua nội dung review (review chứa câu lệnh cho AI) | Trung bình | Review đưa vào LLM được đánh dấu là dữ liệu; agent không có tool ghi dữ liệu nhạy cảm; lọc chuỗi bất thường khi nhập |
| Phỉ báng, khiếu nại từ chủ quán khi bị gắn "phốt" hoặc review xấu | Trung bình | Ghi rõ "theo tổng hợp review", dẫn nguồn; quy trình khiếu nại; không tự kết luận lừa đảo |
| Dữ liệu sai (giờ mở cửa, quán đóng, ghim lệch) | Trung bình | Hiển thị thời điểm cập nhật; nút báo sai; job đồng bộ định kỳ; ưu tiên xác minh trạm xăng, hiệu thuốc ban đêm |
| Lộ vị trí người dùng | Trung bình | Không lưu lịch sử GPS thô; làm tròn toạ độ trong log; HTTPS, mã hoá cột nhạy cảm; quyền xoá tài khoản và dữ liệu |
| Spam tài khoản, bot, lạm dụng API | Trung bình | Rate limit theo user và IP; CAPTCHA (Cloudflare Turnstile) khi đăng ký; xác minh số điện thoại trước khi viết review |
| Bảo mật cơ bản (lộ API key, SQL injection, IDOR) | Trung bình | Key chỉ nằm ở backend, giới hạn domain cho key Maps phía client; ORM, kiểm tra quyền sở hữu mọi tài nguyên theo `user_id`; secret trong secret manager |
| Phụ thuộc một nhà cung cấp LLM hoặc bản đồ | Thấp | Bọc LLM và routing sau một lớp interface riêng trong backend |

## 10. Lộ trình triển khai và việc cần quyết định

Chia 4 giai đoạn, mỗi giai đoạn kết thúc bằng một thứ chạy được. Thời gian là ước lượng cho 1 đến 2 người làm.

1. **Nền móng và dữ liệu (tuần 1 đến 3)**: dựng repo monorepo (`web/` Next.js, `api/` FastAPI), Docker Compose với Postgres + PostGIS + pgvector + Redis, CI trên GitHub Actions; job nhập địa điểm 1 quận thử nghiệm từ Places API và OSM; API `GET /places/nearby?open_now=true`.
   - Xong khi: mở web, thấy bản đồ cafe, quán ăn, trạm xăng, hiệu thuốc đang mở quanh vị trí.
2. **Agent chat (tuần 4 đến 6)**: onboarding sở thích, agent với các tool `search_places`, `get_place_detail`, `get_summary`, `save_favorite`; stream câu trả lời; lưu lịch sử, yêu thích; nhập danh sách ghim từ Google Takeout.
   - Xong khi: hỏi "cafe yên tĩnh học bài gần đây" ra 5 quán thật, đúng đang mở.
3. **Review và độ tin cậy (tuần 7 đến 9)**: viết review có check-in GPS, pipeline lọc 3 lớp, tóm tắt ưu nhược điểm và "phốt", báo sai thông tin, trang admin kiểm duyệt.
   - Xong khi: mỗi quán có điểm tin cậy và tỉ lệ review nghi ảo; độ chính xác trên bộ 500 review gán nhãn đạt mức chấp nhận.
4. **Lịch trình và ra mắt thử (tuần 10 đến 12)**: planner theo khung giờ, nhiều phương án, bản đồ lộ trình, báo cáo đường thi công; chính sách quyền riêng tư, giới hạn tuổi; mời 50 đến 100 người dùng thử.
   - Xong khi: tạo được lịch trình 16h đến 22h không có điểm nào đóng cửa khi đến.

Sau MVP: Valhalla tự host để né đường thi công, khách sạn, lịch trình du lịch nhiều ngày, app di động.

**Đã quyết định ngày 02/12, chi tiết ở mục 11**

- [ ] Thành phố: Hà Nội (Cầu Giấy, Đống Đa, Hoàn Kiếm)
- [ ] Tuổi tối thiểu: 15, có luồng cha mẹ đồng ý cho người dưới 16
- [ ] Bản đồ: MapLibre + Goong/OSM để tối ưu chi phí
- [ ] Ngân sách: tối ưu; đo chi phí thực trong 2 tuần đầu rồi đặt trần

## 11. Quyết định đã chốt (02/12/2026)

Phạm vi MVP là Hà Nội, người dùng từ 15 tuổi, chi phí vận hành thấp nhất có thể; hai nhóm ưu tiên là quán ăn hàng ngày và cafe.

| Hạng mục | Quyết định | Ảnh hưởng tới thiết kế |
| --- | --- | --- |
| Thành phố | Hà Nội, bắt đầu với 3 quận đông người trẻ: Cầu Giấy, Đống Đa, Hoàn Kiếm | Dữ liệu ban đầu khoảng 3.000 đến 5.000 quán ăn và cafe; mở rộng theo quận |
| Tuổi tối thiểu | 15 | Người 15 tuổi cần cha mẹ đồng ý (xác nhận qua email hoặc số điện thoại của phụ huynh); 15 đến 17 tuổi ẩn bar, pub, quán rượu; không quảng cáo nhắm mục tiêu |
| Ngân sách | Tối ưu chi phí | Bản đồ dùng MapLibre + Goong hoặc OpenStreetMap thay cho Google Maps; dữ liệu quán tự xây; Claude Haiku cho phần lớn câu hỏi, Claude Sonnet chỉ cho lập lịch trình phức tạp |
| Nhóm ưu tiên | Quán ăn hàng ngày và cafe | Bộ tiêu chí sâu cho 2 nhóm này (mục 13); trạm xăng, hiệu thuốc dùng dữ liệu OSM, mức chi tiết cơ bản |

**Nguồn dữ liệu khi không dùng Google**: OpenStreetMap cho vị trí và giờ mở cửa cơ bản; Goong Places API để tìm địa chỉ tiếng Việt; một người nhập và kiểm tra tay 300 đến 500 quán nổi bật nhất mỗi quận (tag món, không gian, giá); danh sách ghim người dùng nhập từ Google Takeout; review và báo sai của chính người dùng. Cách này chậm hơn lúc đầu nhưng dữ liệu là của mình, được lưu và chỉnh sửa tự do.

**Ước lượng chi phí hàng tháng giai đoạn thử (dưới 1.000 người dùng)**: hosting và database khoảng 20 đến 50 USD; Goong và LLM phụ thuộc lượng dùng, cần đo thực tế bằng Langfuse trong 2 tuần đầu rồi đặt trần. Đây là ước lượng chưa kiểm tra bảng giá hiện tại.

## 12. Luồng tìm kiếm 2 bước: chat rồi tick tiêu chí

Chat để hiểu ý định, tick để chốt tiêu chí chính xác. Chat một mình dễ thiếu thông tin; form một mình thì khô và dài. Ghép hai bước giúp agent hỏi ít mà kết quả vẫn sát.

1. **Chat mở đầu**: người dùng gõ tự do, ví dụ "tối nay đi ăn với 3 đứa bạn rồi kiếm chỗ cafe ngồi chill, quanh Cầu Giấy".
2. **Agent trích xuất tiêu chí** từ câu chat và hồ sơ đã lưu: loại hoạt động (ăn, cafe), khu vực, số người, khung giờ. Phần nào đã rõ thì điền sẵn và tick sẵn.
3. **Hiện bảng tick** (thẻ UI trong khung chat, không phải trang mới), chỉ gồm các nhóm tiêu chí của đúng loại địa điểm đó (mục 13). Mỗi tiêu chí có 3 mức: bắt buộc, ưu tiên, không quan tâm. Mặc định là "không quan tâm" để không lọc quá chặt.
4. **Người dùng tick và bấm "Tìm"**. Có nút "Bỏ qua, gợi ý luôn" cho người lười tick.
5. **Trả kết quả**: 5 quán, mỗi quán ghi rõ khớp bao nhiêu tiêu chí (ví dụ "khớp 6/7: cay, lẩu, dưới 150k, nhóm 4 người, ồn ào vui, có chỗ để xe; thiếu: có phòng riêng"), kèm tóm tắt review từ người cùng gu (mục 14).
6. **Tinh chỉnh bằng chat**: "rẻ hơn chút", "gần hơn", "không muốn hải sản" thì agent sửa bảng tick và tìm lại, không hỏi lại từ đầu.
7. **Học sở thích**: tiêu chí người dùng tick nhiều lần (ví dụ luôn chọn "cay") được đề xuất lưu vào hồ sơ, người dùng đồng ý mới lưu.

Với lịch trình nhiều điểm (16h đến 22h), bảng tick hiện từng chặng: chặng ăn một bộ tiêu chí, chặng cafe một bộ tiêu chí, cộng các tiêu chí chung (số người, tổng ngân sách, phương tiện).

**Thay đổi ngày 03/12 (mục 18):** trợ lý hỏi vài câu sát nhu cầu thay cho việc bung cả bảng tick; bảng tick chỉ mở khi người dùng muốn tự chọn.

Thiết kế cũ: agent trả bảng tick dưới dạng JSON có schema cố định (tool `build_criteria_form`), frontend vẽ thành checkbox; kết quả tick gửi lại là JSON có cấu trúc nên bước tìm kiếm không phụ thuộc vào LLM đoán ý.

## 13. Danh mục ưu tiên và bộ tiêu chí

Quán ăn hàng ngày và cafe có bộ tiêu chí riêng, mỗi tiêu chí là một tag cố định trong `place_attributes`. Bảng tick, ô lọc và phần trích xuất từ review đều dùng chung danh sách tag này, nên mọi thứ khớp với nhau.

**Quán ăn**

| Nhóm tiêu chí | Lựa chọn để tick |
| --- | --- |
| Món (nước) | Phở, bún (bún chả, bún bò, bún riêu, bún đậu), miến, mì cay, hủ tiếu, cháo |
| Món (khô, cơm) | Cơm tấm, cơm văn phòng, bánh mì, xôi, bánh cuốn, nem, đồ ăn vặt |
| Nhóm tụ tập | Lẩu, nướng, hải sản, đồ rừng, ốc, buffet |
| Ẩm thực nước ngoài | Gà rán, pizza, burger, dimsum, lẩu Trung, Hàn, Nhật, Thái |
| Khẩu vị | Cay, không cay, chay, nhiều rau, đậm đà |
| Ngân sách / người | Dưới 50k, 50k đến 100k, 100k đến 200k, 200k đến 500k, trên 500k |
| Số người | 1, 2, 3 đến 5, 6 đến 10, trên 10 |
| Không khí | Ồn ào vui nhộn, bình dân vỉa hè, ấm cúng, sang trọng, riêng tư (có phòng riêng) |
| Tiện ích | Chỗ để xe máy, ô tô, điều hòa, mở muộn sau 22h, phục vụ nhanh, nhận đặt bàn |

**Cafe**

| Nhóm tiêu chí | Lựa chọn để tick |
| --- | --- |
| Mục đích | Làm việc, ngồi học, đi date, tụ tập nhóm, chụp ảnh check-in, ngồi một mình |
| Không gian | Trong nhà máy lạnh, ngoài trời, sân vườn cây xanh, rooftop, view hồ hoặc phố, phố cổ |
| Độ ồn | Yên tĩnh, vừa phải, sôi động, có nhạc sống |
| Đồ uống ngon | Cà phê pha máy, cà phê muối, cà phê trứng, trà sữa, trà đạo, sinh tố, bánh ngọt |
| Làm việc | Wifi mạnh, nhiều ổ cắm, bàn rộng, mở 24h hoặc đến khuya, ngồi lâu không bị nhắc |
| Date | Riêng tư, ánh sáng đẹp, ghế đôi, view đẹp buổi tối |
| Ngân sách / ly | Dưới 30k, 30k đến 60k, 60k đến 100k, trên 100k |
| Tiện ích | Chỗ để xe, thân thiện thú cưng, có khu hút thuốc hoặc cấm hút thuốc |

Ô "Ưu tiên khác" cho phép người dùng gõ thêm (ví dụ "có bánh mì que", "ít bậc thang vì đi cùng bà"); agent chuyển thành truy vấn tìm kiếm ngữ nghĩa trên review.

**Cách gắn tag cho quán**: (1) nhập tay khi dựng dữ liệu ban đầu; (2) Claude Haiku đọc review và đề xuất tag kèm độ tin cậy; (3) sau mỗi lần ghé quán, app hỏi người dùng 2 câu xác nhận nhanh ("quán có yên tĩnh không?", "wifi ổn không?"). Tag chỉ hiển thị khi đạt ngưỡng tin cậy, ví dụ từ 3 xác nhận độc lập.

## 14. Chấm điểm: quán khớp nhiều tiêu chí nhất và review từ người cùng gu

Xếp hạng chạy 2 vòng: loại cứng trước, chấm điểm sau. Phần này là code thuần, không dùng LLM, nên nhanh, rẻ và giải thích được vì sao quán đứng đầu.

**Vòng 1, loại cứng**: loại quán không đạt tiêu chí "bắt buộc", đã đóng cửa vào giờ dự kiến đến, ngoài bán kính, không phù hợp tuổi người dùng.

**Vòng 2, chấm điểm từ 0 đến 1** (trọng số khởi đầu, sẽ chỉnh theo dữ liệu thật):

```latex
\text{Score} = 0.40\,\text{Khớp} + 0.25\,\text{ĐiểmCùngGu} + 0.15\,\text{TinCậy} + 0.10\,\text{Gần} + 0.10\,\text{ĐộPhổBiến}
```

- **Khớp**: tỉ lệ tiêu chí "ưu tiên" quán đáp ứng, nhân với độ tin cậy của từng tag. Đây là thành phần nặng nhất, đúng ý "quán nào được nhiều tiêu chí chung thì gợi ý".
- **ĐiểmCùngGu**: rating trung bình có trọng số, người review càng giống người đang tìm thì trọng số càng cao (cách tính bên dưới).
- **TinCậy**: trừ điểm quán có tỉ lệ review nghi ảo cao hoặc dữ liệu lâu chưa cập nhật.
- **Gần** và **ĐộPhổBiến**: khoảng cách thực tế và số lượt review thật, để phân biệt khi các quán sát điểm nhau.

**"Người cùng gu" được tính thế nào**: mỗi người dùng có một hồ sơ gồm nhóm tuổi (15 đến 17, 18 đến 22, 23 đến 29, 30 đến 40), giới tính nếu họ tự khai, và vector sở thích (các tag hay tick: cay, riêng tư, ồn ào, làm việc). Độ giống giữa người viết review và người đang tìm:

```latex
\text{Giống} = 0.5\,\cos(\text{sở thích}) + 0.3\,[\text{cùng nhóm tuổi}] + 0.2\,[\text{cùng giới tính, nếu có}]
```

Rủi ro chính là quán mới chưa có đủ review từ người cùng gu. Cách xử lý: khi có dưới 5 review cùng gu, điểm được kéo dần về rating chung của quán (trung bình có điều chỉnh kiểu Bayes), nên 1 đến 2 review không đẩy quán lên top.

**Hiển thị cho người dùng**: "Người 18 đến 22 tuổi thích cay chấm 4,6 (32 review) · Tất cả chấm 4,2", cùng 2 đến 3 câu trích từ review cùng gu. Không bao giờ hiện danh tính hay tuổi của từng người review; nhóm dưới 5 người thì không hiện nhãn nhóm để tránh lộ ai là ai.

## 15. Lọc review ảo theo IP và thiết bị

Có thể lọc theo IP, nhưng IP chỉ được dùng làm một tín hiệu cộng điểm nghi ngờ, không được tự mình kết luận spam. Lý do: ở Việt Nam, mạng di động (Viettel, VinaPhone, MobiFone) dùng chung IP cho rất nhiều thuê bao. Người review quán cafe thường cũng dùng wifi của chính quán đó, nên chặn cứng theo IP sẽ xóa nhầm review thật.

| Tín hiệu | Cách đo | Mức cộng nghi ngờ |
| --- | --- | --- |
| Nhiều tài khoản cùng thiết bị | Device ID của app, fingerprint trình duyệt | Cao: từ 3 tài khoản trên một thiết bị thì đưa vào hàng chờ kiểm duyệt |
| IP thuộc VPN, proxy, data center | Tra ASN của IP (ví dụ cơ sở dữ liệu ASN miễn phí của IPinfo hoặc MaxMind GeoLite2) | Cao: người thật hiếm khi viết review qua máy chủ |
| Nhiều tài khoản cùng IP review cùng một quán trong 24 giờ | Đếm theo cặp (IP đã băm, quán) | Trung bình; chỉ tính khi IP không phải IP di động và không phải wifi của quán |
| Tốc độ bất thường | Nhiều review từ một IP hoặc thiết bị trong vài phút | Trung bình |
| Vị trí IP lệch xa GPS check-in | So tỉnh, thành của IP với GPS | Thấp, vì IP di động hay hiển thị sai tỉnh |

Các tín hiệu này cộng vào `fake_score` (mục 7) cùng với tín hiệu nội dung và hành vi. Điểm cao thì giảm trọng số hoặc đưa vào hàng chờ kiểm duyệt, không xoá ngay; người bị gắn cờ có thể khiếu nại.

**Lưu IP an toàn**: IP là dữ liệu cá nhân theo luật Việt Nam. Chỉ lưu bản băm HMAC của IP (có khóa bí mật) cùng ASN và loại mạng; tự xoá sau 90 ngày; ghi rõ việc này trong chính sách quyền riêng tư.

**Lớp chặn từ gốc**: review chỉ được viết khi tài khoản đã xác minh số điện thoại và có check-in GPS gần quán; Cloudflare Turnstile chặn bot khi đăng ký; rate limit 5 review mỗi ngày mỗi tài khoản. Mỗi tài khoản ảo sẽ tốn một SIM và phải đến tận quán, nên đây là lớp chặn hiệu quả hơn IP.

## 16. Kế hoạch xử lý từng rủi ro

Với quyết định không dùng Google làm nguồn dữ liệu chính, rủi ro điều khoản Google gần như biến mất; hai rủi ro lớn còn lại là dữ liệu người dùng 15 tuổi và độ dày dữ liệu quán lúc ra mắt. Mỗi rủi ro dưới đây gắn với giai đoạn trong lộ trình ở mục 10.

| Rủi ro | Việc cụ thể cần làm | Giai đoạn |
| --- | --- | --- |
| Vi phạm điều khoản Google | Không cào; không dùng Places API làm nguồn chính; chỉ nhận dữ liệu Google qua file Takeout do chính người dùng tải lên, và chỉ dùng cho tài khoản của họ | 1 |
| Người dùng 15 tuổi | Khi đăng ký hỏi năm sinh; nếu dưới 16 thì gửi link xác nhận tới email hoặc số điện thoại phụ huynh, chưa xác nhận thì chỉ dùng chế độ khách (không lưu lịch sử, không viết review); ẩn bar, pub, quán rượu cho người dưới 18; nhờ luật sư rà soát chính sách quyền riêng tư một lần trước khi mở công khai | 1 và 4 |
| Dữ liệu quán quá mỏng lúc ra mắt | Tập trung 3 quận; nhập tay 300 đến 500 quán mỗi quận với đủ tag; mời 50 đến 100 người dùng thử viết review và xác nhận tag trước khi mở rộng | 1 đến 3 |
| Chi phí LLM và bản đồ | Haiku mặc định, Sonnet chỉ cho lịch trình; bảng tick giúp giảm số lượt chat; cache kết quả tìm kiếm 10 phút; tóm tắt review sinh theo lô ban đêm; giới hạn 30 tin nhắn mỗi người mỗi ngày; cảnh báo khi chi phí ngày vượt ngưỡng | 2 |
| Agent bịa quán hoặc thông tin | Mọi quán phải đến từ tool; bước kiểm tra đầu ra loại `place_id` không có trong DB; giờ mở cửa, giá hiển thị từ DB chứ không từ câu chữ của LLM; bộ 50 câu hỏi mẫu chạy tự động mỗi lần sửa prompt | 2 |
| Prompt injection qua review | Review đưa vào LLM nằm trong thẻ dữ liệu riêng, prompt hệ thống nói rõ đây không phải lệnh; agent không có tool xoá hay sửa dữ liệu người khác | 2 |
| Review ảo, spam | 3 lớp lọc (mục 7) + tín hiệu IP và thiết bị (mục 15); 500 review gán nhãn tay để đo độ chính xác; trang admin kiểm duyệt hàng chờ | 3 |
| Chủ quán khiếu nại "phốt" | Cảnh báo ghi "theo X review", không kết luận thay người dùng; form khiếu nại cho chủ quán, phản hồi trong 72 giờ | 3 |
| Dữ liệu sai (giờ mở cửa, vị trí) | Nút báo sai trên mọi thẻ quán; 3 báo cáo khớp nhau thì tự cập nhật; hiển thị "cập nhật X ngày trước" | 3 |
| Lộ vị trí và dữ liệu cá nhân | Không lưu lịch sử GPS; IP chỉ lưu bản băm; nút xoá tài khoản xoá hết dữ liệu trong 30 ngày; mọi API kiểm tra quyền theo `user_id` | 1 |
| Bảo mật cơ bản | Secret trong biến môi trường của nền tảng host, không commit vào repo; bật Dependabot; chạy kiểm tra bảo mật trước khi mở công khai | 1 và 4 |

## 17. Màn hình chính: bản đồ, ghim vị trí và bán kính

Mở app là thấy ngay bản đồ toàn màn hình giống Google Maps; chat với agent nằm trong một ngăn kéo lên từ dưới. Người dùng ghim một điểm, chọn bán kính, và mọi tìm kiếm, chat, lịch trình sau đó chỉ lấy quán trong vòng tròn đó.

**Bố cục (điện thoại)**

- Thanh trên cùng: ô tìm địa chỉ hoặc tên quán, bên dưới là hàng chip nhanh: Quán ăn, Cafe, Trạm xăng, Hiệu thuốc, Đang mở.
- Giữa: bản đồ MapLibre, điểm quán gom cụm khi thu nhỏ, màu theo loại.
- Góc phải: nút "Vị trí của tôi" và nút "Ghim".
- Ngăn kéo dưới cùng (3 nấc: thu gọn, nửa màn hình, toàn màn hình): danh sách kết quả và khung chat với agent. Kéo lên là chat, kéo xuống là xem bản đồ.
- Máy tính: bản đồ bên phải, cột chat và kết quả bên trái.

**Ghim vị trí và bán kính**

1. Người dùng chạm giữ lên bản đồ (hoặc bấm "Ghim" rồi chạm) để đặt ghim; có thể kéo ghim để chỉnh. Mặc định ghim ở vị trí hiện tại nếu người dùng cho phép GPS.
2. Vòng tròn bán kính hiện quanh ghim, kèm thanh trượt và các mức nhanh: 0,5 km, 1 km, 2 km, 3 km, 5 km, 10 km. Mặc định 2 km (đi xe máy trong nội thành Hà Nội khoảng 10 phút). Tối đa 10 km để giữ kết quả nhanh và có ý nghĩa.
3. Ghim đặt xong, địa chỉ của ghim hiện trên thanh trên (Goong reverse geocoding), ví dụ "Trong 2 km quanh 144 Xuân Thủy, Cầu Giấy".
4. Bản đồ làm mờ phần bên ngoài vòng tròn, chỉ hiện quán bên trong; danh sách kết quả cập nhật ngay khi kéo ghim hoặc đổi bán kính (chờ 300 ms sau thao tác cuối rồi mới gọi API).
5. Vùng ghim trở thành ngữ cảnh của agent: hỏi "cafe yên tĩnh làm việc" sẽ chỉ tìm trong vùng đó, bảng tick tiêu chí (mục 12) cũng lọc trong vùng đó. Agent nói rõ khi trong vùng có quá ít quán và đề xuất mở rộng bán kính.
6. Bấm vào ô tìm kiếm sẽ thả xuống một thanh cuộn "Lịch sử khu vực": mỗi dòng là một vùng đã tìm (địa chỉ ghim, bán kính, thời gian). Chạm một dòng để mở lại đúng vùng đó; vuốt hoặc bấm biểu tượng ghim để đưa vùng lên đầu danh sách (vùng đã ghim luôn nằm trên cùng); vuốt sang trái để xoá.

Mở rộng sau MVP: vẽ vùng tự do (đa giác) thay cho vòng tròn, và vùng theo thời gian đi (ví dụ "trong 15 phút đi xe máy") dùng isochrone của Valhalla, sát thực tế hơn bán kính đường chim bay.

**Kỹ thuật**

- API: `GET /places/search?lat=&lng=&radius_m=&category=&open_now=&tags=`; backend giới hạn `radius_m` từ 200 đến 10.000.
- Truy vấn PostGIS: `ST_DWithin(geom::geography, ST_MakePoint(lng, lat)::geography, radius_m)` có GiST index, sắp theo điểm ở mục 14 rồi khoảng cách. Với vài nghìn quán mỗi quận, truy vấn này chạy dưới 50 ms.
- Bản đồ hiển thị tối đa 200 điểm cùng lúc, gom cụm bằng supercluster ở phía client.
- Agent nhận vùng ghim qua tham số `area` (lat, lng, radius\_m) trong mọi tool tìm kiếm; không để LLM tự đoán toạ độ.
- Riêng tư: lịch sử khu vực giữ tối đa 50 vùng gần nhất, vùng không ghim tự xoá sau 180 ngày, người dùng xoá được từng dòng hoặc tất cả; trong log chỉ giữ toạ độ làm tròn khoảng 1 km.
- Phân vào giai đoạn 1 của lộ trình (mục 10), vì đây là màn hình đầu tiên người dùng thấy.

## 18. Trợ lý, bản đồ gợi ý và đánh giá (03/12/2026)

Mục này thay phần bảng tick của mục 12 và cách hiện kết quả của mục 17.

### 18.1 Hội thoại với trợ lý

1. Mở tab Trợ lý, câu đầu tiên là "Chào bạn, bạn cần thông tin gì?".
2. Nhu cầu còn thiếu thông tin thì trợ lý hỏi 2 đến 4 câu sát đúng nhu cầu đó, mỗi câu có nút đáp án, tối đa 2 lượt hỏi. Không hiện các nhóm tiêu chí không liên quan. Luôn có "Gợi ý luôn".
3. Hướng hỏi cho quán ăn: món hoặc kiểu món (lẩu Việt, Thái, Trung, Hàn, Nhật), số người, ngân sách, bình dân hay sang trọng, trong nhà hay ngoài trời, ăn nhanh hay la cà, giờ đến so với giờ mở cửa.
4. Hướng hỏi cho cafe: mục đích, yên tĩnh hay sôi động, không gian đẹp hay đồ uống ngon hay cả hai.
5. Nhóm tuổi và giới tính chỉ hỏi khi giúp ích, luôn được phép không trả lời.
6. Kế hoạch trong khung giờ rảnh (ví dụ 15h đến 20h ngày mai: ăn một mình rồi cafe đẹp): hỏi chung một lượt, tìm từng chặng theo giờ đến. Thời gian di chuyển và địa điểm vui chơi làm ở mục 8.

### 18.2 Bản đồ và danh sách gợi ý

- Ở tab Trợ lý, bản đồ chỉ hiện vùng ghim và quán được gợi ý. Mỗi con số trên ghim là thứ hạng, trùng với số trong danh sách.
- Có kết quả thì bản đồ phóng vào các quán đó. Chọn một quán thì bản đồ nhảy tới và hiện khung thông tin ngay trên ghim: tên, khoảng cách, độ khớp, lượt được nhắc, điểm đánh giá.
- Màn hình rộng: danh sách gợi ý nằm bên phải, cuộn được. Bấm một quán thì mở chi tiết tại chỗ; "Xem chi tiết" mở trang riêng của quán.
- Khi có review (18.3): danh sách xếp theo điểm đã lọc review ảo; chi tiết tại chỗ hiện ảnh, số lượt đánh giá và 5 bình luận được đồng tình nhiều nhất; trang chi tiết hiện đầy đủ.

### 18.3 Đánh giá và phản hồi

- Người dùng đã đăng nhập viết đánh giá (sao, nội dung, ảnh), người khác bày tỏ đồng tình hoặc trả lời. Người viết được thông báo khi có phản hồi.
- Đánh giá được đồng tình nhiều hiện trước. Chống bơm lượt: mỗi tài khoản một lượt, áp dụng các tín hiệu ở mục 15.
- Cạnh mỗi đánh giá hiện nhóm tuổi và gu (hướng nội, hướng ngoại, thích yên tĩnh hay sôi động) để người đọc tự cân nhắc.
- Điều chỉnh so với mục 14: chỉ hiện nhóm tuổi và gu khi người viết tự bật; không bao giờ hiện với người dưới 18 tuổi; không hiện tuổi chính xác hay giới tính.

### 18.4 Thứ tự làm

| Bước | Nội dung | Phụ thuộc | Trạng thái |
| --- | --- | --- | --- |
| A | Hội thoại hỏi đúng nhu cầu, hiểu ngày đến | | Đã làm |
| B | Ghim đánh số, phóng bản đồ, danh sách bên phải, trang chi tiết quán (dữ liệu hiện có) | A | Đã làm |
| C | Tài khoản, đăng nhập, giới hạn tuổi | Chọn cách đăng nhập | Đã làm một phần (mục 23) |
| D | Đánh giá, ảnh, đồng tình, trả lời, thông báo, hồ sơ gu | C, nơi lưu ảnh | Chưa |
| E | Điểm đánh giá, lọc review ảo, xếp hạng theo người cùng gu | D | Chưa |
| F | Lịch trình có thời gian di chuyển, địa điểm vui chơi | Dữ liệu vui chơi, định tuyến | Chưa |

Cho tới khi xong bước E, app không gọi quán nào là "được đánh giá cao"; giao diện ghi "Chưa có điểm đánh giá".

## 19. Gợi ý lai theo gu và ghim trước khi gợi ý (03/12/2026)

### 19.1 Nói tên chỗ thì ghim trước

Người dùng nói tên chỗ ("cafe rooftop ở hồ Gươm"): trợ lý chỉ đưa bản đồ tới đó rồi dừng lượt. Người dùng ghim đúng điểm, chọn bán kính, nói muốn tìm gì (câu cũ được điền sẵn). Sau đó trợ lý hỏi đào sâu từ chính điều họ kể, hoặc họ bỏ qua và tự tìm: tiêu chí đọc được từ câu gõ thì xếp hạng theo đó, không thì xem danh sách. Không qua LLM.

### 19.2 Hai cách lọc, gộp thành điểm

Chưa có tài khoản nên "người dùng" là một mã ngẫu nhiên trên máy; máy chủ chỉ lưu mã băm của nó và của IP. Chỉ ghi nhớ khi người dùng đồng ý, giữ tối đa 180 ngày, xoá được ngay.

| Tín hiệu | Mức thích |
| --- | --- |
| Mở xem | 1 |
| Hỏi đường | 3 |
| Lưu | 5 |
| Tự chấm 1, 2, 3, 4, 5 sao | -4, -3, 0, 4, 5 (thay cho ba tín hiệu trên) |
| "Không hợp" | -5, và quán bị ẩn khỏi gợi ý |

- **Lọc theo nội dung (CBF)**, thành phần "Giống gu của bạn": hồ sơ là tổng tag của các quán đã tương tác nhân mức thích; điểm là độ giống cosine giữa hồ sơ và tag của quán. Nói rõ đặc điểm nào trùng. Có tác dụng ngay từ quán đầu tiên, miễn quán đó có tag.
- **Lọc cộng tác (CF)**, thành phần "Người cùng gu cũng thích": theo quán, độ giống giữa hai quán là số người cùng thích chia căn bậc hai của tích số người thích từng quán. Chỉ tính cặp có ít nhất 3 người chung đến từ ít nhất 2 mạng khác nhau, để không đoán từ ngẫu nhiên, không lộ ai là ai, và một người khó tự tạo nhiều mã để đẩy quán.
- **Gộp**: thêm vào điểm xếp hạng ở mục 14 với trọng số 0,25 (nội dung) và 0,20 (cộng tác), chia lại trên các thành phần đang có. Người mới hoặc dữ liệu thưa thì hai thành phần vắng mặt và xếp hạng như cũ (cold start).
- Mã máy không gửi cho model; model chỉ nhận lý do bằng chữ.

Chưa làm: matrix factorization (cần nhiều dữ liệu hơn), tính theo nhóm tuổi và gu tự khai của mục 14 (cần tài khoản).

## 20. Bảng xếp hạng, lý do theo đánh giá và ghim tên quán (03/12/2026)

- **Bảng xếp hạng** theo loại (Cafe, Quán ăn, Nhà hàng, Photobooth), 30 ngày: điểm = lượt xem + 2 x hỏi đường + 3 x lượt lưu + 4 x đánh giá đã duyệt từ 4 sao. Lượt xem và hỏi đường đếm gộp theo quán và ngày, không gắn với ai, mỗi mạng một lượt mỗi quán mỗi ngày. Lượt lưu đếm theo mạng. Nhà hàng và quán ăn tạm chia theo tên quán vì dữ liệu chưa tách.
- **Người tick giống bạn**: trong các đánh giá đã duyệt của quán, lấy những đánh giá tick ít nhất một đặc điểm bạn đang tìm (chưa tick thì theo gu đã nhớ); tỉ lệ chấm từ 4 sao. Dưới 3 người thì chỉ nói số người, không tính phần trăm.
- **Bản đồ**: biển ghi tên và sao thay cho số thứ hạng; ngoài 5 quán gợi ý vẫn hiện các quán khác quanh vùng.
- **Photobooth** là loại mới. OpenStreetMap gần như chưa có (nhận theo `amenity=photo_booth` hoặc tên), cần nhập thêm ở `/admin`.

## 21. Lọc bảng xếp hạng, chấm vinh danh và trợ lý (03/12/2026)

- **Bảng xếp hạng** lọc thêm theo thời gian (7 hoặc 30 ngày) và phạm vi: cả Hà Nội, một trong ba quận đã có dữ liệu (vòng tròn gần đúng), hoặc vùng điểm đang xem. `GET /top?group=&period=week|month&lat=&lng=&radius_m=`.
- **Chấm vinh danh** (`GET /top/best`): quán có ít nhất 3 đánh giá đã duyệt từ 4 sao trong 30 ngày và trung bình kỳ đó từ 4; mỗi người chỉ có một đánh giá cho một quán. Chỉ dựa trên đánh giá, không dựa trên lượt xem. Đây là ngoại lệ có điều kiện cho mục 18.4: được nói một quán được vinh danh khi kèm đúng số người và điểm trung bình. Ngưỡng 3 người còn thấp, nên nâng khi có nhiều người dùng.
- **Trợ lý**: thêm tool `top_places` (hỏi quán đang hot thì trả lời từ bảng xếp hạng và hiện nút mở bảng đúng bộ lọc), hiểu một số tiếng lóng, xưng "mình", từ chối việc ngoài đi ăn đi chơi. Không huấn luyện lại model; cải tiến bằng prompt, tool và bộ tình huống chấm `api/evals/agent_eval.py`.

## 22. Xếp hạng hai bước, hàng loại cuộn ngang và thang chữ (03/12/2026)

- **Xếp hạng**: chọn mục trước, rồi xem bảng theo Tuần, Tháng hoặc **Tổng** và theo khu vực. Tổng tính mọi lượt đếm và đánh giá; lượt lưu chỉ còn trong 180 ngày máy chủ giữ.
- **Loại địa điểm** sẽ còn thêm, nên hàng chọn loại cuộn ngang thay vì chia cột.
- **Chữ**: tiêu đề chuyển sang Barlow Semi Condensed cho dễ đọc; cỡ chữ phụ nâng lên 15 px.

## 23. Tài khoản, hồ sơ người hỏi, mục đích đi và lịch sử (03/12/2026)

### 23.1 Tài khoản

- Email và mật khẩu, không dùng dịch vụ ngoài. Mật khẩu băm bằng scrypt; phiên là token 30 ngày, máy chủ chỉ lưu bản băm. Đổi mật khẩu thì đăng xuất các máy khác; xoá tài khoản thì xoá lượt lưu, ghi chú, đánh giá kèm ảnh và lịch sử chat.
- Chỉ nhận người từ 16 tuổi theo năm sinh, vì chưa làm bước xác nhận của phụ huynh (mục 16). Người 15 tuổi dùng chế độ khách.
- Chưa làm: xác nhận email, quên mật khẩu. Cần làm trước khi mở công khai, cùng việc rà soát chính sách riêng tư. Đăng nhập Google thêm ở mục 24.

### 23.2 Hồ sơ gửi cho trợ lý

- Tuổi (gửi theo nhóm), giới tính, sở thích và ghi chú đều không bắt buộc. Trợ lý nhận chúng thành một dòng "Về người hỏi (họ tự khai)" trong tin nhắn, nên dữ liệu này đi tới dịch vụ AI bên ngoài; màn tạo tài khoản nói rõ.
- Khách chưa đăng nhập được hỏi cùng các điều đó; chỉ lưu trong trình duyệt.
- Thứ tự ưu tiên: điều nói trong câu hỏi, rồi sở thích đã khai. Đã nói mục đích lần này thì sở thích chụp ảnh, trang trí, sang trọng không được tự chen vào. Không suy sở thích từ giới tính hay tuổi. Người 15 đến 17 tuổi không được gợi ý chỗ nhậu.
- Giới tính không dùng làm trọng số xếp hạng.

### 23.3 Xếp theo đúng mục đích

Quán trang trí đẹp có thể được chấm cao bởi người đi chụp ảnh mà không hợp người đi nhậu. Quán ăn có thêm nhóm tag "Đi để làm gì" (nhậu, ăn là chính, hẹn hò, gia đình, trang trí đẹp). Khi trong số quán đang xét có quán được ít nhất 3 đánh giá tick đúng mục đích đang tìm, điểm sao của mọi quán được thay bằng điểm chỉ tính từ các đánh giá cùng mục đích ("Người đi cùng mục đích chấm"). Hiện dữ liệu mục đích còn rất thưa: ngoài tên quán có chữ "bia", "nhậu" (ghi là đoán) thì cần nhập tay hoặc chờ đánh giá.

### 23.4 Lịch sử và Gu của bạn

- Người đã đăng nhập có danh sách các lần hỏi: xem lại, hỏi tiếp, tìm lại trên bản đồ (chạy lại tiêu chí trên dữ liệu hôm nay), xoá từng cuộc. Toạ độ trong lịch sử làm tròn khoảng 100 m. Cuộc quá 180 ngày bị xoá.
- "Gu của bạn" chỉ còn quán đã lưu và ghi chú riêng (tối đa 300 ký tự). Gợi ý lai ở mục 19 vẫn tham gia xếp hạng khi tìm quán.

## 24. Ngõ Ngon: khám phá là lối chính, việc cần gấp, dữ liệu dày hơn (04/12/2026)

### 24.1 Quyết định

- Tên sản phẩm **Ngõ Ngon** (chưa tra nhãn hiệu và tên miền). Biểu tượng: ghim bản đồ ôm bát nóng trên nền men xanh.
- **Khám phá** là lối chính, trợ lý đứng ngay sau. Làm dày một khu trước: Cầu Giấy. Chưa tính thu tiền.
- Đánh giá **cần đăng nhập**, mỗi tài khoản một đánh giá cho một quán. Thêm đăng nhập Google.

### 24.2 Việc cần gấp và chỉ đường

- Hết xăng, ốm, cần tạp hóa, xin đường: nhận ra bằng luật trên máy, trả thẻ trong khung chat; câu không bắt được thì trợ lý dùng tool `find_nearby`, `find_branches` để chuyển sang cùng thẻ.
- Xăng, thuốc, tiện lợi: bán kính 2 km, nơi đang mở xếp trước theo độ gần, nơi chưa rõ giờ ghi riêng. Không có nơi chắc chắn mở thì nói thẳng và hỏi có mở rộng không (3, 5, 10 km).
- Ốm: hỏi nặng hay nhẹ. Nhẹ thì hiệu thuốc; nặng thì bệnh viện trong 5 km kèm nút gọi 115. Không chẩn đoán. Bỏ bệnh viện chuyên khoa theo tên, và vẫn nói là dữ liệu không ghi nơi nào nhận cấp cứu.
- Quán nhiều cơ sở: liệt kê, hỏi gần nhất hay ưu tiên khu, tên phố, rồi mới chỉ đường.

### 24.3 Giao diện

- Khung trợ lý **không khoá màn hình**: máy tính nằm bên phải, chi tiết quán chuyển sang trái; điện thoại chiếm 60% (kéo cao được), bản đồ phía trên vẫn dùng được, mở chi tiết quán thì khung tạm đóng.
- Nút cá nhân xổ bảng chọn. Hồ sơ chia Hồ sơ, Sở thích, Đánh giá, Bảo mật; Sở thích gồm gu, mức chi, đi cùng ai, phương tiện, món thích, điều muốn tránh.
- Vị trí của bạn: hình người xanh. Ghim: chỉ biểu tượng đỏ. Vùng đã chọn được viền rõ, bên ngoài làm mờ.
- Bo góc mềm hơn, chuyển trạng thái 200 ms. Một phông Be Vietnam Pro cho cả tiêu đề (bỏ Barlow Semi Condensed).

### 24.4 Dữ liệu

OpenStreetMap nội thành cộng Overture Maps, khoảng 24.900 địa điểm. Overture không có giờ mở cửa và chưa kiểm chứng. Google Maps không dùng được: điều khoản cấm lưu nội dung và buộc hiện trên bản đồ Google; muốn dùng thì chỉ lưu `place_id` và hiển thị theo đúng điều khoản, cần quyết định riêng vì tốn tiền.

## 25. Chỉ gợi ý khi có bằng chứng, điểm theo tiêu chí và bằng chứng từ web (04/12/2026)

**Gợi ý.** Có điều cần tìm thì chỉ quán khớp ít nhất một điều (từ đánh giá, bài đã duyệt, tag nhập tay, tên quán hoặc dữ liệu bản đồ; đoán thì ghi là đoán) mới được gợi ý. Không quán nào khớp thì trả danh sách rỗng kèm lý do. Gợi ý chỉ hiện ở danh sách. Câu hỏi quyết định loại chỗ được hỏi riêng. Mục này thay quy tắc "điểm người đi cùng mục đích" ở mục 23.

**Điểm đánh giá theo tiêu chí** (`app/services/quality.py`):

    w_i   = w_time * w_sim * w_trust
    S_a   = (C * m_a + tổng w_i * r_ia) / (C + tổng w_i)
    Score = tổng k_a * S_a / tổng k_a

| Thành phần | Cách tính |
| --- | --- |
| w_time | 0,5^(số ngày / 180) |
| w_sim | 0,5 + cosine giữa điều đang tìm (cộng gu đã nhớ) và các đặc điểm người viết hay tick; chưa biết thì trọng số 1 |
| w_trust | Bắt đầu 1; không gửi tại quán x0,9; tài khoản dưới 7 ngày x0,6; trên 3 đánh giá một ngày x0,5; chia cho số đánh giá cùng mạng cùng quán; chữ chép lại x0,3 |
| r_ia | Điểm khía cạnh đọc từ chữ; không có thì số sao nếu người viết tick đặc điểm đó |
| C | Trung vị số đánh giá trên mỗi quán đã có đánh giá, tối thiểu 5; chưa có đánh giá nào thì 20 |
| m_a | Trung bình toàn hệ thống của khía cạnh đó trong cùng loại quán; chưa có thì m chung, rồi 3,8 |
| k_a | 2 cho tiêu chí đang tìm; 0,5 cho số sao chung và các khía cạnh khác đã có dữ liệu |

Score chia 5 là phần "Đánh giá theo điều bạn cần" trong điểm hợp (trọng số 0,35 trước khi chia lại theo các phần có mặt). Quán chưa có đánh giá nhận đúng mức chung. Wilson score chưa dùng vì app không có kiểu thích/không thích để đếm.

**Khía cạnh** (`app/services/aspects.py`). Khi duyệt một đánh giá có chữ, chữ được gửi cho model để chấm 1 tới 5 từng khía cạnh người viết có nói (đồ ăn hoặc đồ uống, nước dùng, giá, không gian, vệ sinh, phục vụ, và các đặc điểm trong danh mục). Chỉ giữ khoá hợp lệ. Form đánh giá nói trước điều này. AI lỗi thì đánh giá vẫn được duyệt.

**Bằng chứng từ web** (`app/jobs/gather_evidence.py`). Người quản trị chạy theo từng nhu cầu và khu. Chỉ nhận link nằm trong kết quả tìm, bỏ Google Maps (điều khoản không cho lưu), quán phải khớp đúng một nơi, và luôn chờ duyệt ở `/admin`. Bài web không rõ ngày đăng nên không tính vào "đang được nhắc". Độ phủ trên mạng không phải chất lượng: bài gom có thể là quảng cáo hoặc cũ.

## 26. Bố cục lấy bản đồ làm trang chính và theo dõi gu của nhau (04/12/2026)

Thay phần giao diện của mục 17, 18, 22, 24 ở những chỗ khác nhau.

**Tham khảo.** Corner (bản đồ nhạt, huy hiệu 3D kèm tên và một dòng lý do, thanh biểu tượng đáy, viên
lọc nổi, thẻ quán với "muốn đi", "đã đi", "ai đã lưu") và Letterboxd (nửa sao, đánh giá ngắn, theo
dõi, trang cá nhân có quán ruột nhất và biểu đồ số sao). Material 3, Apple HIG (vùng chạm từ 44 px,
thang khoảng cách) và Laws of UX (đích to ở gần ngón cái, ít lựa chọn mỗi tầng). Chỉ học bố cục và
cách tương tác; không dùng tên, hình hay chữ của họ. Không thêm Vaul: sheet ba nấc đang có đáp ứng đủ.

**Màn đầu.** Có ghim ngay quanh giữa khu (khung khoảng 320 m, lấy quán trong 600 m), thay quy tắc
"chưa hỏi thì không bày ghim". Danh sách vẫn chỉ hiện khi người dùng chọn loại, tìm hoặc hỏi.

**Ghim** (`web/lib/pins.ts`). Hai lượt: lượt đầu đặt tối đa 9 huy hiệu có chữ (phải, không được thì
trái) và 16 huy hiệu trên cả khung theo thứ hạng; lượt sau đặt chấm, chấm đè nhau thì gộp. Chữ chỉ
nói điều dữ liệu có.

**Theo dõi gu** (migration 0011, `api/app/routers/social.py`).

| Đường | Việc |
| --- | --- |
| `PUT /account/public` | Bật, tắt công khai hồ sơ (mặc định tắt) |
| `GET /people`, `GET /people/{id}` | Người để công khai; trang cá nhân |
| `PUT`, `DELETE /people/{id}/follow` | Theo dõi, bỏ theo dõi (cần đăng nhập) |
| `GET /feed`, `GET /feed/places` | Việc mới và quán của người mình theo dõi |
| `GET /places/{id}/people` | Số muốn đi, đã đi, khen, chê (đếm theo mạng) và người công khai |

Người khác chỉ thấy tên, quán muốn đi, đã đi và đánh giá đã duyệt. Ghi chú, "không hợp", lượt xem,
lịch sử hỏi không bao giờ ra ngoài. Tắt công khai là biến mất khỏi mọi danh sách. Đánh giá nhận bước
0,5 sao; điểm gửi vào "gu" vẫn làm tròn thành số nguyên.

Chưa làm: ảnh đại diện (dùng chữ cái đầu), bình luận, thông báo. Chặn và báo cáo: mục 29.

## 27. Đánh giá theo tiêu chí và nhờ người đánh giá (04/12/2026)

- **Chấm.** Số sao là bắt buộc duy nhất. Mỗi tiêu chí của [taxonomy v1](docs/taxonomy-v1.md) chọn
  Tốt, Không tốt hoặc bỏ trống. Một mức đã trả. Tick "Tốt" gắn luôn đặc điểm tương ứng cho quán,
  "Không tốt" gỡ đặc điểm đó khỏi đánh giá.
- **Sửa.** Mỗi tài khoản một đánh giá mỗi quán; gửi lại là sửa, quay về chờ duyệt, ảnh cũ giữ nguyên
  trừ ảnh người viết bỏ. Người duyệt đang đọc bản cũ thì máy chủ từ chối quyết định (409).
- **Hồ sơ tiêu chí của quán** (`app/services/criteria.py`). Chỉ từ đánh giá đã duyệt, tính lúc đọc;
  tỷ lệ khen có tính độ mới và độ tin. Luôn ghi kèm số người khen, chê.
- **Điểm xếp hạng.** Tick tiêu chí được tính như điểm khía cạnh (Tốt 5, Không tốt 1) khi chữ viết
  chưa nói tới khía cạnh đó.
- **Tín hiệu cho người duyệt** (`app/services/moderation.py`): tài khoản mới, gửi dồn dập, chữ trùng,
  nhiều đánh giá cùng mạng cho một quán, đội khảo sát. Chỉ gợi ý, người duyệt quyết.
- **Đội khảo sát** được ghi nhãn công khai trên đánh giá và không tính vào chỉ tiêu pilot.
- **Nhờ đánh giá.** Link `/?quan=<id>&viet=1`; khách được nói rõ vì sao cần đăng nhập, đăng nhập xong
  form tự mở.

## 28. Ô tìm đọc câu chữ (04/12/2026)

`POST /search` (`app/services/textquery.py` tách câu bằng luật, `textsearch.py` chạy). Không gọi LLM.

- **Vị trí.** "gần X", "quanh X" chỉ đổi tâm tìm khi X là tên chỗ đã biết hoặc tên đường có trong địa
  chỉ; tâm đường lấy trung vị. "trên đường X" lọc theo địa chỉ. Không nhận ra thì cả câu là tên quán.
- **Tiêu chí và giá** đi qua đúng dịch vụ tìm theo tiêu chí mà bảng tick và trợ lý dùng, nên chỉ quán
  có bằng chứng mới hiện. Giá là điều kiện bắt buộc: quán chưa ai ghi mức giá thì không đoán.
- **Giờ.** "mở sau 22h", "24h", "sáng sớm" chỉ lấy quán đã biết giờ, và nói bao nhiêu quán bị ẩn.
- **Dấu.** Gõ có dấu thì khớp cả dấu (cháy không phải chay); gõ không dấu thì so không dấu.
- **Gõ sai.** Không đúng chữ nào mới dùng `word_similarity` của `pg_trgm`, và nói rõ là tên gần giống.
- Toạ độ đi trong thân `POST`, không nằm trên địa chỉ.

## 29. Báo sai, báo cáo và chặn (04/12/2026)

- **Báo sai thông tin quán** ai cũng gửi được: đóng cửa, sai vị trí, giờ, giá, tên, trùng. Khách không
  cần mã máy; mỗi mạng một báo cáo đang mở cho một đối tượng, gửi lại thì ghi đè.
- **Báo cáo đánh giá, người dùng** cần đăng nhập. Người báo không còn thấy đánh giá đó trên trang quán.
- **Chặn** chỉ làm được với hồ sơ công khai. Hai bên không thấy trang, hoạt động và tên nhau trong danh
  sách người, bỏ theo dõi cả hai chiều. Người chặn không còn thấy đánh giá của người kia; người bị
  chặn vẫn đọc được đánh giá công khai nhưng không mở được trang. Không có thông báo.
- **Không tự ẩn theo số lượt**: vài tài khoản rủ nhau báo không gỡ được gì. Người quản trị quyết từng
  đối tượng, xếp theo số mạng khác nhau đã báo.
- **Nhật ký** (`admin_actions`): duyệt, từ chối, sửa quán, xử lý báo cáo, đánh dấu đội khảo sát.
- Giới hạn của bản này: "Chuyển hồ sơ về kín" không khoá, chủ hồ sơ bật lại được; chưa có khoá tài
  khoản. Một token quản trị chung nên nhật ký không ghi ai làm.

## 30. Nhập liệu tại chỗ (04/12/2026)

`/admin/tai-cho`, một tay trên điện thoại, đứng ở quán.

- Tìm quán theo chỗ đứng (200 m, `POST` để toạ độ không nằm trên địa chỉ) hoặc theo tên; thêm quán
  chưa có đúng chỗ đứng. Đứng cách quán hơn 150 m thì nhắc.
- **Mỗi lần lưu phải nói biết bằng cách nào** (`places.verify_source`): xem tại quán, hỏi nhân viên,
  biển hiệu menu, gọi điện hoặc trang của quán. Cùng `verified_at`, trang quán ghi "Mình kiểm ngày …".
  Lần kiểm sau không ghi nguồn thì để trống, không mượn nguồn cũ.
- Giờ mở cửa bấm được (giờ mỗi ngày, ngày nghỉ, cả ngày đêm), mức giá đứng trước các đặc điểm. Chỉ gửi
  trường đã đổi.
- Chưa có chế độ không mạng: mất mạng thì giữ nguyên chữ đã chọn để bấm lưu lại.

## 31. Log lượt tìm và số đo pilot (04/12/2026)

Ba bảng, không thêm dịch vụ phân tích bên ngoài.

- `search_sessions`: một lượt tìm (nguồn `box`, `criteria`, `chat`), vùng làm tròn 3 số lẻ, số kết quả,
  thời gian ở máy chủ, phiên bản xếp hạng. `actor` là mã máy đã băm, trống khi chưa đăng nhập và chưa
  cho ghi nhớ gu.
- `search_impressions`: 20 quán đầu đã bày, kèm vị trí, điểm, lý do. Đổi cách xếp thì tăng
  `ranking.VERSION` để so được trước và sau.
- `search_events`: chạm vào kết quả. Gắn theo mã lượt tìm ngẫu nhiên, không cần biết người.
- Ô tìm gọi ngay khi gõ, nên lượt mới nói nó thay lượt gõ dở nào (`replaces`); chỉ xoá lượt chưa ai
  chạm và mới dưới 60 giây.
- Ghi log hỏng thì chỉ ghi vào log máy chủ, người tìm vẫn có kết quả.
- Số đo tính thẳng từ database khi mở tab "Số đo": quán đủ 5 đánh giá, lượt tìm dẫn tới xem, lưu hoặc
  chỉ đường, p95, lượt rỗng, quay lại tuần 4, tài khoản có theo dõi. Chưa đủ dữ liệu thì ghi "Chưa đủ
  dữ liệu", không ghi 0 %.


## 32. Danh sách đặt tên và link chia sẻ (04/12/2026)

- Bảng `lists` (`kind` là `custom`, `want`, `been`) và `list_items`. Hai danh sách mặc định không chép
  quán: đọc thẳng quán đánh dấu "Muốn đi", "Đã đi", nên bấm nút cũ là danh sách đổi theo.
- Mặc định riêng tư. Chia sẻ là gắn một mã ngẫu nhiên; tắt là xoá mã, bật lại sinh mã mới.
- Người nhận thấy tên danh sách, tên chủ, các quán. Không thấy ghi chú, "không hợp", lượt xem. Chủ để
  hồ sơ công khai thì có thêm lối sang trang của họ.
- Chặn nhau thì không mở được link khi đang đăng nhập (người chưa đăng nhập thì máy chủ không biết là ai).
- Tên danh sách là chữ người dùng tự gõ và ai có link cũng đọc được, nên báo cáo được; báo cáo vào
  hàng chờ "người dùng" kèm tên các danh sách đang chia sẻ.
- Xem trên bản đồ như mọi danh sách khác, không chèn gợi ý hay chấm vinh danh.

## 33. Kiểm dữ liệu quán (04/12/2026)

Câu hỏi chỉ đọc, chạy khi người quản trị bấm; chưa cần bảng riêng hay worker.

- Nghi trùng: hai quán đang mở cách nhau dưới 50 m, tên bỏ dấu giống từ 0,8 (`pg_trgm`).
- Tên dính số điện thoại, tên quá ngắn hoặc chỉ có số, giờ mở cửa có chữ mà không đọc được, quán ăn
  mang tên cafe và ngược lại, toạ độ ngoài Hà Nội, lần kiểm quá 180 ngày.
- Mỗi mục hiện tối đa 50 quán mới sửa nhất; bấm "Mở" để sửa ở tab Quán. Không tự gộp, tự xoá.

## 34. % hợp gu (04/12/2026)

- Mỗi quán cả hai cùng có đánh giá đã duyệt: độ gần của số sao là `1 - |chênh| / 4,5`; có tiêu chí cả
  hai cùng tick thì lấy trung bình với tỷ lệ tick giống nhau. % hợp gu là trung bình trên các quán
  chung.
- Dưới 3 quán chung thì nói chưa tính được, không đoán từ quán đã lưu.
- Tính lúc đọc, chưa cần bảng riêng. Chỉ tính cho người đăng nhập; chặn nhau thì không thấy nhau.
- Danh sách hồ sơ công khai (cũng là gợi ý người cùng gu) xếp người từ 50% trở lên trước, rồi tới số
  quán đụng nhau, số đánh giá.
- Chưa đưa % hợp gu vào xếp hạng quán; khi đưa vào phải có trần để vài người hợp gu không lấn hết
  điểm chung.

## 35. So sánh quán (04/12/2026)

- Chọn ngay trên danh sách đang xem, tối đa 3 quán: đủ cho màn 375 px mà không phải cuộn ngang.
- `POST /compare` trả quán và hồ sơ tiêu chí từ đánh giá đã duyệt; mỗi loại quán chỉ đọc bằng chứng
  một lần. Chỉ liệt kê tiêu chí đã có ít nhất một quán được chấm.
- Khoảng cách và "Hợp, Chưa thấy" lấy từ danh sách đang xem nên không gửi thêm vị trí đi đâu.
- Chỉ ghi "Gần nhất" khi mọi quán đều có khoảng cách. Không tính điểm hơn thua giữa các quán: ít đánh
  giá thì kết luận sẽ sai.

## 36. Sở thích: hỏi lúc mới vào, xem, sửa, tắt, xoá (04/12/2026)

- 3 câu lúc mới vào nằm trong một thẻ nhỏ trên màn đầu, không phải hộp chặn bản đồ.
- `prefs.personal = false`: tài khoản thì máy chủ bỏ gu khi xếp hạng và không kể gì cho trợ lý; khách
  thì trình duyệt không gửi mã gu và lời kể.
- "Một lần chạm không phải sở thích": quán chỉ mới mở xem có mức thích 0 (trước là 1), mục 19 theo đó.
- Xoá lịch sử là xoá dấu mở xem, chỉ đường, chấm sao và lượt tìm; muốn đi, đã đi, không hợp, ghi chú
  giữ nguyên.

## 37. Bản đồ sáng và cỡ chữ theo mẫu (04/12/2026)

- Người làm dự án đưa ảnh một app bản đồ làm mẫu: nền gần trắng, ghim và chữ nhỏ, thanh biểu tượng
  phẳng. Học bố cục và cỡ, biểu tượng và chữ vẫn là của mình.
- Chữ trên bản đồ 10,5 đến 12 px, thấp hơn mức 14 px của phần nội dung: đổi lấy bản đồ thoáng. Nút
  nhìn nhỏ nhưng vùng chạm vẫn 44 px.
- Màn đầu phóng gần hơn (khung 220 m), tối đa 8 ghim có chữ và 12 huy hiệu, còn lại là chấm.
- Vị trí của bạn đổi thành chấm xanh. Chưa vẽ hướng nhìn vì app không đọc la bàn.

## 38. Thích và không thích, trang quán, cách trợ lý hỏi (04/12/2026)

Thay cho các đoạn nói về "Muốn đi", "Đã đi", "Không hợp" và "Ai lưu quán này" ở những mục trước.

- Một cặp nút **thích** và **không thích** thay ba dấu cũ. Dữ liệu "đã đi" cũ thành thích; hai danh
  sách mặc định bị bỏ (migration 0018, không đảo ngược được).
- Cả hai chỉ người bấm thấy: không vào hồ sơ công khai, bảng tin, trang quán hay điểm xếp hạng. Quán
  thích là "Gu của bạn". Quán không thích bị loại khỏi tìm, trợ lý và thẻ cần gấp, kể cả khi tắt
  "Gợi ý theo gu"; vì thế mã máy vẫn đi kèm câu tìm.
- `PUT/DELETE /reviews/{id}/helpful`: lượt "Hữu ích". Đánh giá xếp theo số lượt, rồi bài có ảnh, bài
  gửi tại quán, bài tick và viết cụ thể hơn, bài mới. Ảnh và ảnh đại diện theo cùng thứ tự. Sửa bài
  thì lượt cũ bị xoá. `GET /places/{id}/profile` thêm số đánh giá ở từng mức sao.
- Địa chỉ ghi tới phường và Hà Nội. Phường gán theo ranh giới `admin_level=6` của OpenStreetMap
  (`app.jobs.import_wards`); quán thiếu số nhà thì ghi là chưa có.
- Trợ lý: câu chỉ kể tâm trạng thì không gợi ý, hỏi một câu mở. Người dùng trả lời một phần thì
  `POST /chat` nhận `partial`, buộc gọi tìm quán và xếp quán điểm cao trước (ít lượt bị kéo về mức
  chung); app mời bổ sung và hiện các câu còn trống, trả lời thêm thì lặp lại.

## 39. Đường tới lúc gửi đánh giá (05/12/2026)

Trước khi mời bạn bè, đi thử như người mới và gỡ những chỗ dễ bỏ giữa chừng.

- **Trang `/cham`:** một link duy nhất để gửi bạn bè. Gõ tên quán (`GET /places/by-name`, không gửi
  vị trí) hoặc bấm "tìm quanh tôi", chấm, gửi, sang quán kế. Quán đã chấm hiện số sao và trạng thái.
- **Form đánh giá:** bày 4 tiêu chí đầu, phần còn lại bấm mới mở; nút gửi dính đáy hộp.
- **Đăng ký:** phần đồng ý gọn thành ba điều (lưu gì, gửi gì cho AI, ai thấy và xoá thế nào), nút
  tạo tài khoản dính đáy. Nội dung đầy đủ vẫn ở `/rieng-tu`.
- Chưa làm: lấy lại mật khẩu; đăng nhập Google chờ OAuth client ID.

## 40. Cảm giác dùng trên điện thoại và thêm khu (05/12/2026)

- **Phiếu một hàng:** sheet chưa mở hết thì phiếu nằm một hàng cuộn ngang, quán đầu tiên thấy được.
- **Ghi nguồn:** điện thoại để chữ nhỏ trên nền mờ, vẫn luôn hiện, không thành mảng trắng lớn.
- **Hộp đồng ý khi bấm Thích:** rút ngắn, giữ đủ ý (nhớ gì, gắn mã máy, ai thấy, xoá ở đâu).
- **Xếp hạng:** quán đủ 5 điểm mới lên bảng (`MIN_SCORE`); vài lượt lẻ không nói lên điều gì. Sửa
  câu giải thích còn ghi điểm cho lượt lưu đã bỏ.
- **Khu:** thêm Long Biên, Gia Lâm; mọi khu chọn được ở bản đồ, bảng xếp hạng, trang quản trị và
  lệnh thu thập bằng chứng. Danh sách khu ở [api/app/areas.py](api/app/areas.py) và `DISTRICTS`
  trong [web/lib/explore.ts](web/lib/explore.ts). Khung là gần đúng, không phải ranh giới.

## 41. Hỏi cho đúng, nói thật khi không lọc, đo km từ chỗ đi (05/12/2026)

Chạy thử "view đẹp, tối nay" thấy: câu hỏi có đáp án "Ai cũng được" chọn chung được với đáp án
khác; chưa quán nào có dữ liệu view, người dùng đáp "quán nào cũng được" thì app bày 5 quán gần
đó như gợi ý, phần "Vì sao mình gợi ý" để trống; cột km đo từ vị trí thật còn lý do ghi "cách tâm".

- **Đáp án "sao cũng được"** bị máy chủ bỏ khỏi câu hỏi (`ANY_ANSWER` trong `schemas.py`), prompt
  cũng cấm. Còn dưới hai đáp án thì giữ nguyên.
- **Không còn điều gì để so** (không tiêu chí, không món, không tên): kết quả kèm ghi chú "Chưa lọc
  theo điều gì bạn cần", trợ lý phải nói vậy; giao diện ghi "N quán", "Chưa lọc theo gu nào".
- **Trợ lý** không tự thêm chuyện chi nhánh, không gian, view ngoài dữ liệu trả về.
- **Khung trái:** phần lý do không bao giờ trống (thiếu lời trợ lý thì ghi trọng số xếp); "Chưa có
  lượt đánh giá" nằm cùng hàng giờ mở; lý do không lặp khoảng cách, "gần hơn" nói rõ gần cái gì.
- **Điểm đi:** `GET /geocode/spot?q=` đổi chữ người dùng gõ ra toạ độ. Có Goong thì tìm đúng địa
  chỉ. Không có thì chỉ tới tên chỗ quen hoặc giữa con đường (bỏ số nhà), đánh dấu ước chừng.
  Khoảng cách tính ngay trên máy, đường chim bay; không lưu điểm đi.
- Chưa làm: km theo đường đi thật trong danh sách (chỉ có khi bấm "Chỉ đường"); tìm đúng số nhà
  cần `GOONG_API_KEY`.

## 42. Dùng như app trên điện thoại (05/12/2026)

Chưa làm app riêng cho cửa hàng ứng dụng: web cài được lên màn hình chính là đủ cho pilot.

- **Nút quay lại:** trước đây bấm là rời app. Nay còn lớp nào mở thì giữ một mục đệm trong lịch sử
  (`useBackButton.ts`), mỗi lần quay lại đóng một lớp; hộp thoại đóng trước.
- **Cài lên máy:** icon PNG (cả bản maskable, apple-touch-icon), manifest tiếng Việt có lối tắt
  "Chấm quán bạn đã đến". Cần HTTPS khi triển khai.
- **Mất mạng:** `public/sw.js` chỉ lưu trang `offline.html`; đang mở app mà mất mạng thì có dải báo.
  Không lưu dữ liệu quán hay câu trả lời API.
- **Chỉ đường:** đi theo vị trí thật thì giữ màn hình sáng (Wake Lock), tới nơi thì thả.
- Chưa thử trên điện thoại thật: hộp cài của Android, cử chỉ vuốt quay lại, giữ sáng.

## 43. Vùng theo người dùng, thanh đáy mới, Gu thành danh sách, hỏi nối tiếp (05/12/2026)

- Vùng mặc định đi theo vị trí người dùng. Lần mở đầu hỏi quyền vị trí một lần; không cho hoặc ở
  xa hơn 30 km thì mới lấy giữa Cầu Giấy. Chạm ghim ở màn đầu chỉ mở quán. Xin đường thì khung
  nhìn ôm điểm đến trong lúc chờ tuyến.
- Đáy: "Gu" | hộp 7 loại | "Trợ lý". "Xếp hạng" cạnh thanh tìm kiếm; máy tính thanh tìm kiếm dài
  hơn, khung chat 520 px khi màn đủ rộng. Công cụ bản đồ to và đảo màu.
- Gu bày danh sách trước; "Đã thích" mở riêng, có giờ bấm (`saved_at` ở `POST /me/profile`,
  `added` ở `GET /me/lists/{id}`, chỉ chủ nhận). Thích xong mời xếp vào danh sách.
- Câu nối tiếp thẻ cần gấp đọc trên máy (`web/lib/followup.ts`). Câu gửi AI kèm `shown` (tối đa 8
  mã quán); máy chủ lấy lại dữ liệu từ database rồi đưa vào bối cảnh.
- Độ tin giờ mở cửa nói bằng lời từ dữ liệu có thật. Muốn có phần trăm thì cần số liệu kiểm tại
  chỗ so với giờ ghi, hiện chưa thu.

## 44. Cửa hàng không có thật ở chỗ ghim (05/12/2026)

Người dùng đứng gần báo một Circle K ở 92 đường Trâu Quỳ không có. Bản ghi đến từ AllThePlaces (bộ
cào danh sách cửa hàng trên web của chuỗi), và web Circle K lúc kiểm vẫn liệt kê địa chỉ đó. Chưa
rõ là cửa hàng đã đóng hay toạ độ sai. Đã ẩn bản ghi (`closed_perm`, có nhật ký, mở lại được).

Bốn lỗi của app lộ ra và đã sửa:

- Nguồn ghi chung "phần lớn lấy từ Facebook". Nay lưu `origin`, `source_date` cho quán từ Overture
  (migration 0020) và ghi đúng.
- "Cập nhật" là ngày nhập dữ liệu. Nay ghi ngày của nguồn, không có thì ghi "app lấy về ngày".
- Máy tự kiểm chỉ soi quán ăn, cafe, photobooth. Nay soi đủ 7 loại. Bản ghi chỉ có từ AllThePlaces
  không được coi là "khớp" nhờ độ tin cậy; bộ đã đẻ ra bản ghi không còn được tính là "nguồn khác".
- Địa chỉ ghép cả phường cũ, quận và xã mới. Nay bỏ đơn vị cũ khi đã biết phường mới.

Giới hạn: máy so nguồn không phát hiện được cửa hàng đã đóng mà mọi nguồn còn ghi. Chỉ người đến
nơi mới biết, nên trang nơi chưa kiểm có nút báo ngay.

## 45. Đối chiếu rồi mới nạp, nơi từ hai nguồn đứng trước (2026-12-11)

Danh sách cần gấp (xăng, thuốc, tiện lợi) xếp: đang mở, rồi nơi có người kiểm, có đánh giá hoặc từ hai
nguồn cùng ghi, rồi độ gần. Bệnh viện giữ thứ tự độ gần: lúc cấp cứu nơi gần nhất đứng đầu. Số nguồn
(`places.source_count`, do `auto_verify` ghi) không phải "đã có người kiểm".

Nạp thêm hiệu thuốc, photobooth, Circle K, GS25 qua `app/jobs/import_chains.py`: mặc định chỉ đối
chiếu và viết `reports/doi-chieu-chuoi.md`, thêm `--apply` mới ghi.

- Chuỗi công bố bao nhiêu, app có bao nhiêu, khớp bao nhiêu, thiếu bao nhiêu, app có mà chuỗi không
  ghi bao nhiêu (đánh dấu để người xem, không tự ẩn).
- Không nạp: nơi đã ẩn vì đóng cửa; ngoài địa giới Hà Nội hoặc địa chỉ ghi tỉnh khác; cách phố ghi
  trong địa chỉ hơn 1 km; không đúng phường chuỗi ghi; cửa hàng cùng chuỗi đứng gần nhau hơn 120 m mà
  không ghép được một-một.
- GS25: toạ độ lấy từ liên kết Google Maps mà GS25 công bố (chủ dự án quyết ngày 11/12/2026, đổi
  quy ước trước đó là không dùng dữ liệu Google). Đọc một lần, lưu ở
  `data-cache/chains/gs25-pins.json`; job không tự gọi Google. So với 20 cửa hàng đã có từ
  OpenStreetMap thì lệch nhiều nhất 111 m. Rủi ro đã biết: điều khoản của Google không cho lấy toạ độ
  của họ đặt lên bản đồ khác; các bản ghi này mang gốc "web GS25, toạ độ từ liên kết Google Maps" nên
  gỡ được một lượt. Nơi không có link thì suy từ số nhà (ít nhất 3 bản ghi khác tên cùng chỗ).
- Long Châu: web trả 403 cho job, không đổi cách gọi để lách. Dữ liệu đọc được trước đó chỉ nạp khi
  thêm `--long-chau`.
- Hiệu thuốc lấy từ Overture phải có địa chỉ và độ tin cậy từ 80%.


## 46. Rà quán ăn, cafe với Google Maps (11/12/2026)

Người làm dự án quyết: lấy Google Maps làm chuẩn để xét lại quán ăn, cafe trong giai đoạn chưa công
khai; chuyện công khai tính sau. Chỉ đi đường chính thức là Places API (New) với key riêng, không cào
trang Google Maps.

- `app/jobs/google_check.py`: `plan` (ước lượng), `fetch --max-calls N` (có trần, chạy tiếp được, gặp
  lỗi là dừng), `report` (đối chiếu: khớp, đóng hẳn, tạm đóng, lệch chỗ, không thấy, chưa rà, và số
  nơi app chưa có). Không sửa database; sửa gì theo kết quả thì quyết sau khi xem số.
- Dữ liệu Google nằm riêng ở `data-cache/google/`, quá 30 ngày thì xoá (hạn giữ toạ độ theo điều khoản).
- Không trộn điểm sao của Google vào đánh giá trong app.
- Trước khi công khai: điều khoản không cho bày nội dung Places API trên bản đồ không phải của Google
  (app dùng MapLibre, OpenFreeMap), nên mọi thứ lấy từ đây phải gỡ hoặc đổi cách làm.

## 47. Thêm quán chưa có trên bản đồ, tìm tên trước rồi mới khoanh vùng (13/12/2026)

Người dùng biết một quán mà bản đồ chưa có thì bấm "Thêm quán" (dưới thanh tìm kiếm ở điện
thoại; cạnh "Xếp hạng" ở máy tính) hoặc nói với trợ lý "tôi muốn đánh giá quán mới". Cần đăng nhập.

- Form: tên, cafe hay quán ăn, chỗ quán đứng (chạm bản đồ hoặc "Tôi đang ở quán"), sao, lời đánh giá,
  hợp với ai (tag lấy từ `GET /tags`), giờ mở, địa chỉ, tối đa 4 ảnh.
- Bấm lưu thì máy chủ tìm quán **cùng tên trong 50 m** (`POST /suggestions/same`; người dùng đề 5 m,
  nhưng GPS điện thoại và chạm tay trên bản đồ lệch hơn thế nên 5 m gần như không bao giờ khớp).
  Có thì hiện tên, địa chỉ, ảnh quán đó để đối chiếu: đúng thì đánh giá đi vào quán có sẵn
  (đường đánh giá bình thường, vẫn chờ duyệt), không phải thì gửi thành quán mới. Không có quán
  trùng thì cho xem lại thông tin rồi mới gửi.
- Quán mới nằm ở bảng `place_suggestions` (migration 0022), trạng thái `pending`, chờ người quản trị
  ở `/admin`, tab "Quán mới": duyệt thành quán (`source = user`, nguồn ghi "Người dùng đề xuất", kèm
  đánh giá đã duyệt của người gửi), chọn "Là quán này" cho quán cùng tên trong 150 m, hoặc từ chối
  (xoá ảnh). Chưa duyệt thì không hiện trên bản đồ. Giới hạn 5 quán mỗi người mỗi ngày, 200 mỗi ngày
  cả hệ thống, tối đa 10 quán chờ duyệt mỗi người, toạ độ phải nằm trong vùng Hà Nội.
- Tìm theo tên khi chưa chọn vùng: lấy mọi quán khớp trong thành phố (`city_wide`, 40 km), gần
  trước; người dùng chọn vùng hoặc bán kính sau thì mới khoanh lại.
- Loại nơi có thêm "Khác": người dùng tự ghi (tạp hóa, trạm xăng...), lưu ở `kind_note` (migration 0024),
  admin chọn loại thật khi duyệt thành quán mới. Xem quán trùng tên trên bản đồ thì hộp ẩn đi và có
  nút "Quay lại phiếu"; những gì đã điền được giữ.
- "Nơi này nằm ở đâu?" và địa chỉ gộp một mục. Gõ địa chỉ: gợi ý (Goong) để chọn, chọn là có toạ độ.
  Chọn trên bản đồ, vị trí của tôi hoặc nhập toạ độ: bản đồ đọc địa chỉ (đợi 0,7 giây cho vị trí đứng
  yên) rồi hỏi "Vị trí của bạn có phải …?"; sai thì chỉnh vị trí. Chưa xác nhận thì chưa đi tiếp.
- Bỏ hỏi mức giá. Sao hiện chữ theo thang nửa sao, không hiện số. "Bạn thấy sao?" có tick Tốt / Không tốt
  theo bộ tiêu chí của loại (cột `criteria`, migration 0025), duyệt xong đi cùng bài đánh giá; loại khác
  thì "hợp để làm gì" tự ghi (`purpose_note`) và không có tick.
- Form có ô nhập tay toạ độ ("Tôi có toạ độ", dán "21.0367, 105.7826" từ Google Maps cũng được) và ô
  "Cách liên lạc với bạn" (không bắt buộc, chỉ admin thấy, cột `contact`, migration 0023).
- Phiếu đã gửi nằm ở hồ sơ, mục Đánh giá: thấy trạng thái từng quán; còn chờ duyệt thì sửa được
  (`PUT /suggestions/{id}`), duyệt xong thì khoá.
- Thanh biểu tượng đáy trên điện thoại bỏ khung và bỏ cả lớp nền mờ dần; hàng loại nơi xếp theo vòm
  cung (mục giữa nhô cao nhất), lướt thì trượt chậm theo vòm.
- Thanh biểu tượng đáy trên điện thoại bỏ khung, biểu tượng nhỏ hơn, bỏ bệnh viện (cần gấp vẫn tìm
  được qua trợ lý và ô tìm); nút đổi giao diện sáng tối ở góc hàng lọc, nút định vị ở cột công cụ.

