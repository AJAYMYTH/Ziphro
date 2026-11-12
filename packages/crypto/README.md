# @ziphro/crypto

Zero-knowledge client-side cryptography for **Ziphro**, supporting both Web Crypto (`@ziphro/crypto/web`) and Node.js `node:crypto` (`@ziphro/crypto/node`).

- **PBKDF2 (600,000 iterations, SHA-256)** + **HKDF** domain-separated key derivation (`authSecret` and client-only `encKey`).
- **AES-256-GCM** authenticated encryption with Additional Authenticated Data (`AAD`) envelope binding.

## Installation

```bash
npm install @ziphro/crypto@preview
```

## License

MIT
