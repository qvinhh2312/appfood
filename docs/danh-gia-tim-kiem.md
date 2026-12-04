# Đánh giá tìm kiếm

Bộ 50 truy vấn ở [api/evals/search_queries.json](../api/evals/search_queries.json), cách chấm ở
[api/evals/search_eval.py](../api/evals/search_eval.py).

```bash
cd api
.venv/Scripts/python evals/search_eval.py --out ket-qua.json
```

Máy chủ API phải đang chạy. Không gọi LLM, không tốn tiền. Mặc định chấm `POST /search`; thêm
`--legacy` để chấm đường cũ chỉ so tên (`GET /places/search`).

## Cách chấm

- Vùng thử: giữa Cầu Giấy (21.03, 105.7875), bán kính 3 km.
- 29 câu về tên quán và món tự chấm theo tên. Tên có dấu phải khớp cả dấu ("Phố" không phải "phở").
- 21 câu còn lại cần người chấm: ghi `1` hoặc `0` vào `api/evals/search_labels.json`, dạng
  `{"q32": {"<place_id>": 1}}`. Chạy với `--out` để lấy `place_id` của 5 kết quả đầu.
- Precision@5 chia cho số kết quả có được (tối đa 5). Không có kết quả là 0.
- Chưa đo Recall@5: cần danh sách đầy đủ quán đúng cho từng câu, mà chưa ai gắn.

## Baseline ngày 04/12/2026

Đường đang chấm: `GET /places/search?q=` (chỉ so tên, không dấu). `POST /search` chưa có.

| Nhóm | Số câu | Không có kết quả | Precision@5 |
| --- | --- | --- | --- |
| Tên quán | 8 | 1 | 0,88 |
| Món có dấu | 10 | 0 | 0,98 |
| Món không dấu | 8 | 0 | 0,91 |
| Vị trí | 5 | 5 | 0 |
| Tiêu chí | 7 | 7 | 0 |
| Ngân sách | 3 | 3 | 0 |
| Giờ mở cửa | 3 | 3 | 0 |
| Ngữ nghĩa | 6 | 6 | 0 |
| **Cả bộ** | **50** | **25 (50%)** | **0,48** (29 câu theo tên: 0,83) |

Thời gian trả lời trên máy phát triển: p50 33 ms, p95 57 ms. Chưa phải số đo production.

Chỉ tiêu pilot: không có kết quả dưới 10%, Precision@5 từ 0,7.

## Sau khi có `POST /search` (04/12/2026)

| Nhóm | Số câu | Không có kết quả | Precision@5 |
| --- | --- | --- | --- |
| Tên quán | 8 | 0 | 0,97 |
| Món có dấu | 10 | 0 | 1,00 |
| Món không dấu | 8 | 0 | 0,91 |
| Vị trí | 5 | 0 | 1,00 (2 câu chấm theo tên; 3 câu chờ người chấm) |
| Tiêu chí | 7 | 6 | 0,14 |
| Ngân sách | 3 | 3 | 0 |
| Giờ mở cửa | 3 | 0 | chờ người chấm |
| Ngữ nghĩa | 6 | 5 | 0 (một câu có kết quả chờ chấm) |
| **Cả bộ** | **50** | **14 (28%)** | **0,65** trên 43 câu chấm được (29 câu theo tên: 0,97) |

p50 44 ms, p95 147 ms trên máy phát triển.

Đọc dè dặt: luật tách câu được viết khi đã nhìn thấy 50 câu này, nên số trên lạc quan hơn câu người
thật gõ. Cần thêm câu mới lấy từ log pilot rồi chấm lại.

14 câu còn trống đều vì chưa có dữ liệu (tiêu chí, giá, ngữ nghĩa). Muốn xuống dưới 10% phải thu
thập: đặc điểm quán và mức giá, qua công cụ nhập tại chỗ và đánh giá.

## Đọc baseline thế nào

Số quán trong khung Cầu Giấy ([api/app/areas.py](../api/app/areas.py)):

| Loại | Số quán | Có giờ mở cửa | Có mức giá |
| --- | --- | --- | --- |
| Quán ăn | 2775 | 57 (2%) | 0 |
| Cafe | 1452 | 44 (3%) | 0 |

Cả database chưa có đặc điểm nào gắn cho quán (`place_attributes` rỗng) và chưa có đánh giá nào.

- **Code sửa được:** câu có vị trí (5 câu, cần tách phần "gần đây", "quanh ..."), gõ sai chính tả
  (`pg_trgm`), "quán ăn chay" (cần bỏ chữ chỉ loại). Khoảng 7 câu.
- **Code không sửa được:** tiêu chí, ngân sách, giờ, ngữ nghĩa (khoảng 18 câu). Không có dữ liệu thì
  viết bộ lọc giỏi đến đâu cũng trả về rỗng. Chừng nào chưa thu thập, tỷ lệ không có kết quả trên bộ
  này khó xuống dưới khoảng 36%, xa mốc 10%.
- **Chưa phải lý do làm hybrid search:** embedding trên tên quán cũng không biết quán nào yên tĩnh.
  Đo lại sau khi có dữ liệu rồi mới quyết.
