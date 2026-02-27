MindLog – Personal Journal App (Vanilla JavaScript)
📌 Project Description

MindLog is a secure and modern Personal Journal web application built using HTML, CSS, and Modular Vanilla JavaScript.

It allows users to write, manage, and analyze their daily thoughts and moods in a clean, distraction-free interface. The application is fully client-side and stores data securely using the browser’s LocalStorage.

MindLog demonstrates advanced frontend architecture using modular patterns, state management, encryption for private entries, accessibility best practices, and performance optimizations — without using any frameworks.

🚀 Features

Create, Edit, and Delete journal entries

Mood selection with emoji indicators

Real-time search with debouncing

Mood-based filtering

Calendar View with keyboard navigation

Mood Analytics Chart (Chart.js)

Journal Streak counter

Dark / Light theme toggle

Pagination (20 entries per page)

Per-entry Print option

Export backup (JSON format)

Import backup (Valid JSON structure only)

Secret Folder with password protection

AES-GCM encryption for private entries

Accessible custom confirmation dialogs

Toast notification system

PWA-ready (Manifest + Service Worker)

Offline support (cache-first strategy)

🔐 Security & Privacy

MindLog includes a fully implemented Secret Folder system:

Password-protected access

SHA-256 password hashing

PBKDF2 key derivation

AES-GCM encryption for private entries

Session-based decryption

Secure reset mechanism

Private entries remain encrypted in LocalStorage and are decrypted only after successful authentication.

🏗 Architecture

The application follows a modular IIFE-based architecture:

Utils Module – Validation, sanitization, helpers

Storage Module – LocalStorage handling

State Module – Business logic & state management

UI Module – DOM rendering & accessibility

Privacy Module – Encryption & Secret Folder logic

App Module – Application orchestration

EventBus – Lightweight pub-sub communication

This ensures:

No global scope pollution

Clean separation of concerns

Scalable structure

Maintainable production-ready code

📊 Advanced Features

Theme-aware chart updates (no re-render animation cost)

Debounced search for performance

Keyboard-accessible calendar navigation

Custom ARIA-compliant confirm dialog

Corrupted storage recovery detection

Quota error handling

Versioned Service Worker cache cleanup

🛠 Technologies Used

HTML5

CSS3 (Custom Properties + Responsive Design)

JavaScript (ES6+)

LocalStorage API

Web Crypto API (Encryption)

Chart.js (Analytics)

Service Worker API

Web App Manifest

📂 Project Structure
mindlog/
│
├── index.html
├── style.css
├── script.js
├── manifest.json
├── service-worker.js
└── README.md
▶ How to Run the Project

Download or extract the project folder.

Open the project directory.

Double-click index.html.

The application will open in your browser.

No installation or external setup is required.

To enable full PWA functionality:

Run using a local server (optional but recommended)

Example: VS Code Live Server

🎯 Learning Concepts

This project demonstrates:

Modular JavaScript architecture

State management without frameworks

DOM manipulation best practices

Secure client-side encryption

Accessibility (ARIA, keyboard navigation)

Performance optimization techniques

Progressive Web App fundamentals

Local data persistence strategies

📌 Author

Developed for academic and portfolio purposes.
Designed to demonstrate enterprise-level frontend architecture using pure JavaScript.