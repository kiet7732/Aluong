<div align="center">

# 🚀 NextStep — Quản lý lịch làm & lương

Ứng dụng di động **React Native (Expo)** dành cho người làm part-time, sự kiện (PB / PG / SUP / Leader / Helper) giúp quản lý ca làm việc, theo dõi lương chưa nhận / đã nhận, phân tích ảnh tuyển dụng bằng AI và đồng bộ đám mây mã hóa đầu cuối (E2EE).

[![Expo](https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white)](https://expo.dev)
[![React Native](https://img.shields.io/badge/React_Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://reactnative.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Firebase](https://img.shields.io/badge/Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge)](LICENSE)

<br />

[![Tải APK Android](https://img.shields.io/badge/📲_Tải_APK_Android_(EAS_Build)-EA580C?style=for-the-badge)](https://expo.dev/accounts/kiet7732/projects/work-salary-tracker/builds/f786095b-318f-4077-8861-e2674b53bfc5)

</div>

---

## 📲 Tải & Trải nghiệm ngay (Android APK)

- **Link tải trực tiếp (Expo EAS Build):** [Tải NextStep APK cho Android](https://expo.dev/accounts/kiet7732/projects/work-salary-tracker/builds/f786095b-318f-4077-8861-e2674b53bfc5)
- Mở link trên điện thoại Android → bấm **Install / Download** để cài đặt và trải nghiệm ngay chế độ **Demo**, **Dùng cục bộ** hoặc **Đăng nhập Google**.

---

## 📱 Ảnh demo ứng dụng

<table>
  <tr>
    <td align="center">
      <img src="docs/demo/home.jpg" width="240" alt="Tổng quan" /><br />
      <sub><b>🏠 Tổng quan</b></sub>
    </td>
    <td align="center">
      <img src="docs/demo/calendar.jpg" width="240" alt="Lịch làm việc 3 màu" /><br />
      <sub><b>📅 Lịch làm việc</b></sub>
    </td>
    <td align="center">
      <img src="docs/demo/stats.jpg" width="240" alt="Thống kê thu nhập" /><br />
      <sub><b>📊 Thống kê thu nhập</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/demo/create-job.jpg" width="240" alt="Tạo lịch & AI Phân tích" /><br />
      <sub><b>✨ Tạo lịch & AI Phân tích</b></sub>
    </td>
    <td align="center">
      <img src="docs/demo/settings.jpg" width="240" alt="Cài đặt & Chủ đề" /><br />
      <sub><b>⚙️ Cài đặt & Chủ đề</b></sub>
    </td>
    <td align="center">
      <img src="docs/demo/login.jpg" width="240" alt="Đăng nhập" /><br />
      <sub><b>🔐 Đăng nhập</b></sub>
    </td>
  </tr>
</table>

---

## ✨ Tính năng nổi bật

- 🤖 **AI Phân tích ảnh & tin tuyển dụng (Gemini AI):** Chọn ảnh bài tuyển dụng (Facebook/Zalo) và tích vị trí (`PB`, `PG`, `SUP`, `Leader`, `Helper`) để AI tự động trích xuất tên công việc, ngày, khung giờ ca làm, mức lương và ghi chú; giữ lại ảnh gốc đính kèm trực tiếp trong công việc.
- ⚡ **Tạo lịch nhanh & trực quan:** Gợi ý 5 công việc gần nhất theo tài khoản, chọn khung giờ kéo trượt (giờ `00–23`, phút `00/15/30/45`), tự động nhận diện `Ca Sáng / Ca Chiều / Ca Tối`, hỗ trợ tính lương theo ca, theo ngày hoặc trọn gói.
- 📅 **Lịch làm việc phân 3 màu rõ ràng:** Phân biệt nhanh trên từng ngày — 🔵 **Chưa làm**, 🟠 **Chưa trả lương**, 🟢 **Đã trả lương**; chạm ngày trống để thêm lịch ngay.
- 📊 **Thống kê thu nhập theo tháng & năm:** Biểu đồ cột 12 tháng, lọc nhanh theo năm, xem chi tiết lịch sử công việc đã thanh toán.
- 🔔 **Nhắc lịch thông minh:** Tự động nhắc trước giờ làm **3 tiếng** và hỗ trợ đặt nhắc nhận lương; banner thông báo trong app hỗ trợ vuốt trái/phải để đóng.
- 🔒 **Offline-first & Mã hóa đầu cuối (E2EE):** Lưu trữ cục bộ bằng **SQLite**, đồng bộ đám mây qua **Firebase Firestore** với mã hóa **AES-256**, lưu ảnh qua **Cloudinary** (có cache offline).
- 🎨 **4 chủ đề màu & hiệu ứng nền:** `Sunrise`, `Emerald`, `Sky` và `Midnight` (OLED Dark Mode) kèm hiệu ứng nền chuyển động mượt mà (có thể bật/tắt theo từng tài khoản trong Cài đặt).

---

## 🛠️ Công nghệ sử dụng

| Thành phần | Công nghệ |
| :--- | :--- |
| **📱 Mobile Framework** | Expo SDK, React Native, Expo Router, TypeScript |
| **💾 Local Storage** | Expo SQLite (Offline-first) |
| **☁️ Cloud & Security** | Firebase Auth, Cloud Firestore, AES-256 E2EE |
| **🖼️ Media Storage** | Cloudinary (Base64 Upload + Offline Cache) |
| **🤖 AI & Notifications** | Google Gemini API, Expo Notifications |

---

## 🚀 Cài đặt & Chạy dự án

### 1. Cài đặt dependencies

```bash
npm install
```

### 2. Cấu hình biến môi trường

Sao chép file mẫu `.env.example` thành `.env` và điền khóa của bạn (file `.env` đã được bỏ qua trong `.gitignore`):

```bash
cp .env.example .env
```

> 💡 Nếu không điền `.env`, bạn vẫn có thể chạy ngay ở chế độ **Dùng cục bộ (Offline)** và **Trải nghiệm Demo**.

### 3. Chạy ứng dụng

```bash
npx expo start
```

### 4. Build APK (EAS Build)

```bash
npx eas-cli build -p android --profile preview
```

---

## 📄 Giấy phép

Dự án được phát hành theo giấy phép **[MIT License](LICENSE)** — bạn có thể tự do sử dụng, chỉnh sửa và phát triển thêm.
