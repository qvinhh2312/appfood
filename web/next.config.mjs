// "standalone" chỉ bật khi dựng image (web/Dockerfile); trên máy phát triển `next start` chạy như cũ.
/** @type {import("next").NextConfig} */
export default process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {};
