// Re-export validation logic from server/validation.js (pure ES module, ใช้บน Workers Runtime ได้)
// เก็บไว้ที่นี่เพื่อให้ Pages Functions import จากโฟลเดอร์เดียวกันได้สะดวก

export {
  ALLOWED_ICONS,
  ALLOWED_SOCIAL_PLATFORMS,
  cleanText,
  normalizeUrl,
  normalizeBool,
  normalizeIcon,
  normalizeSocialPlatform,
  validateUsername,
  validatePassword,
  validateProfileInput,
  validateLinkInput,
  validateSocialInput,
  validateHighlightInput,
  validateMessageInput,
  validateOrderIds,
  detectImageType,
} from '../../../server/validation.js';
