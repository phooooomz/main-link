// Security logger for Cloudflare Pages Functions
// ส่ง log ไม่ออกฐานข้อมูล (เก็บไว้ดูผ่าน Cloudflare Dashboard / wrangler tail)
export function createSecurityLogger() {
  return function log(event, meta = {}) {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      event,
      ...meta,
    });
    // eslint-disable-next-line no-console
    console.log(`[SEC] ${line}`);
  };
}
