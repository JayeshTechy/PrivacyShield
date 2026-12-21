# PrivacyShield 🛡️

**Intelligent Document Redaction & Privacy Protection Platform**

PrivacyShield is a document privacy protection application designed to detect sensitive information in documents and help users redact it before sharing. It combines a React frontend with a Java Spring Boot backend.

## ✨ Features

- Upload documents for scanning.
- Detect sensitive information in documents.
- Review detected sensitive data.
- Redact sensitive information from documents.
- Download the redacted document.
- Generate reports and review scan information.

## 🧰 Tech Stack

### Frontend
- React
- Vite
- JavaScript
- Axios
- Lucide React
- CSS

### Backend
- Java 21
- Spring Boot
- Spring Data JPA
- Maven
- Hibernate

### Database
- PostgreSQL
- Neon Database

## 📁 Project Structure

```text
PrivacyShield/
│
├── privacyshield-api/
│   ├── src/
│   ├── pom.xml
│   ├── mvnw
│   └── mvnw.cmd
│
├── privacyshield-frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── vite.config.js
│
├── privacyshield-api.code-workspace
├── .gitignore
└── README.md
```

## 🚀 Getting Started

### Prerequisites

Install the following:

- Java 21
- Node.js and npm
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/JayeshTechy/PrivacyShield.git
cd PrivacyShield
```

### 2. Run the Backend

Open a terminal:

```bash
cd privacyshield-api
```

For Windows:

```powershell
.\mvnw.cmd spring-boot:run
```

Backend runs at:

`http://localhost:9090`

### 3. Run the Frontend

Open another terminal from the project root:

```bash
cd privacyshield-frontend
npm install
npm run dev
```

Frontend runs at:

`http://localhost:5173`

Open the frontend URL in your browser.

## 🔗 Application Architecture

```text
User
  |
  v
React Frontend
  |
  v
Spring Boot REST API
  |
  v
Document Detection & Redaction
  |
  v
PostgreSQL Database
```

## 👥 Development

PrivacyShield is developed as a collaborative hackathon project.

## 📄 License

This project is currently developed for hackathon and educational purposes.
