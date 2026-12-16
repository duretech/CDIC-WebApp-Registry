# CDIC-WebApp-Registry

This repository contains the source code for the **CDIC Web Application**.

This document describes setup, configuration, authentication, and deployment steps.


---

## 📦 Prerequisites

- Node.js v16 or above
- npm (comes with Node.js)
- Google Maps API Key
- Backend Server URL
- Access to deployment server
- Basic auth key

---

## ⚙️ Runtime Configuration

### 📁 File Location
public/runtime-config.json

### ✏️ Required Configuration

```json
{
  "basename": "cdicv2",
  "baseUrl": "https://YOUR_BASE_URL/",
  "apiServiceKey": "https://YOUR_BASE_URL/service/api/",
  "apiSurveyKey": "https://YOUR_BASE_URL/service/",
  "googleMapAPIKey": "YOUR_GOOGLE_MAPS_API_KEY",
  "basicAuth": "Basic YOUR_BASIC_AUTH_KEY"
}
```

> Replace `YOUR_BASIC_AUTH_KEY` with your **own Base64-encoded key** during development and deployment.

---

## 🔐 Encryption secrets

The app encrypts browser storage and offline database records in the browser. The source ships with placeholders only. Replace each placeholder with a value you generate locally, then rebuild. Do not commit the real values.

These values are compiled into the frontend bundle. They keep the repository free of real keys. They do not stay secret from someone who can read the built JavaScript.

Use the same key and IV everywhere that must read data encrypted by another environment. Changing a value makes data already encrypted with the old value unreadable. That includes `localStorage` and the offline PouchDB data.

### Which file to edit

| Placeholder | File | Rule |
|---|---|---|
| `YOUR_AES_KEY_16B` | `src/imon/encryption/AesEnc.js` | Exactly 16, 24, or 32 characters (AES-128, AES-192, or AES-256) |
| `YOUR_AES_IV_16CH` | `src/imon/encryption/AesEnc.js` | Exactly 16 characters |
| `YOUR_AES_PASSPHRASE` | `src/imon/encryption/AESUtil.js` | At least 32 random characters |
| `YOUR_CRYPTOJS_SECRET_KEY` | `src/imon/encryption/CryptoJS.js` | At least 32 random characters |
| `YOUR_OFFLINE_DB_PASSWORD` | `src/db.js` | At least 32 random characters |
| `YOUR_POUCHDB_PASSWORD` | `src/imon/config/pouchDB.js` | At least 32 random characters |

`AesEnc.js` encrypts login credentials and other values stored in the browser. `AESUtil.js` is the passphrase used by the API encryption helper. `CryptoJS.js` is a separate text encryption helper. `src/db.js` and `src/imon/config/pouchDB.js` are the passwords for the two offline databases.

### How to create the values

From the project root, with Node.js:

```bash
# AesEnc.js SECRET_KEY — 32 characters, AES-256
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"

# AesEnc.js INIT_VECTOR — 16 characters
node -e "console.log(require('crypto').randomBytes(8).toString('hex'))"

# Passphrase or database password — use a new value for each file
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

OpenSSL does the same thing:

```bash
openssl rand -hex 16
openssl rand -hex 8
openssl rand -base64 32
```

### Replace them

1. Generate one key and one IV for `src/imon/encryption/AesEnc.js`.
2. Replace `YOUR_AES_KEY_16B` and `YOUR_AES_IV_16CH` in that file. The key length must be 16, 24, or 32 characters, and the IV must be 16 characters. A different length makes AES encryption fail.
3. Generate a separate passphrase for each of the other four files.
4. Replace `YOUR_AES_PASSPHRASE` in `src/imon/encryption/AESUtil.js`.
5. Replace `YOUR_CRYPTOJS_SECRET_KEY` in `src/imon/encryption/CryptoJS.js`.
6. Replace `YOUR_OFFLINE_DB_PASSWORD` in `src/db.js`.
7. Replace `YOUR_POUCHDB_PASSWORD` in `src/imon/config/pouchDB.js`.
8. Rebuild with `npm run build`.

---

## 🔐 Basic Authentication Configuration

Basic Authentication requires a Base64-encoded value derived from username and password use below default credentials for same:

```
username:admin
password:Test@123
```

### Example Format (Placeholder Only)

```
Basic YOUR_BASIC_AUTH_KEY
```

⚠️ The above value is a **placeholder** and does NOT represent real credentials.

---

## 🛠 How to Generate Base64 Auth

### JavaScript
```js
const username = "admin";
const password = "Test@123";
const auth = "Basic " + btoa(username + ":" + password);
```

### Java
```java
String username = "admin";
String password = "Test@123";

String auth = "Basic " + Base64.getEncoder()
    .encodeToString((username + ":" + password).getBytes());
```

---

## 📁 Deployment Folder (basename)

The `basename` defines the deployment folder name.

Deployment URL:
```
https://YOUR_SERVER_URL/cdicv2
```

---

## 🖼 Media Folder Setup

Create a media folder at:
```
https://YOUR_SERVER_URL/media
```

Required files:
- logo.png
- landingpage.png

---

## 🔐 Content Security Policy (CSP)

File: `public/index.html`

Add your server URL to `connect-src`:
```
https://YOUR_SERVER_URL
```

---

## ▶️ Deployment Steps

1. Generate build
```bash
npm run build
```

2. Create folder `cdicv2` on server

3. Copy build ZIP into folder

4. Extract ZIP inside `cdicv2`

5. Verify URL
```
https://YOUR_SERVER_URL/cdicv2
```

---

## ✅ Final Checklist

- runtime-config.json updated
- encryption placeholders replaced in `AesEnc.js`, `AESUtil.js`, `CryptoJS.js`, `src/db.js`, and `src/imon/config/pouchDB.js`
- placeholder Base64 key replaced during deployment
- basename matches folder
- media folder created
- CSP updated
- build deployed successfully
