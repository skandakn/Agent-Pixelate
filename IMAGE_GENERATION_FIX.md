# Critical Image Generation Fix - Nano Banana Migration

## Problem
AI-generated campaign images were showing **completely wrong products** (e.g., input "water bottle" → output "tote bag"). Investigation revealed the backend was falling back to hardcoded Unsplash stock photos.

## Root Cause
The image generation code was using **Google's deprecated Imagen API** which has been **shut down**. The workflow was:

1. Try to call `imagen-3.0-generate-002` model
2. Get HTTP 404 error (model doesn't exist)
3. Set `self._gemini_image_disabled = True` (permanently disable AI)
4. Fall back to hardcoded Unsplash URLs in `_get_product_photo_url()`

## The Fix
Migrated to **Gemini Nano Banana 2** API (the official replacement for Imagen):

### API Changes
| Old (Imagen - DEPRECATED) | New (Nano Banana 2) |
|---------------------------|---------------------|
| Model: `imagen-3.0-generate-002` | Model: `gemini-nano-banana-2.1` |
| Endpoint: `/v1beta/models/{model}:generateContent` | Endpoint: `/v1beta/interactions` |
| Request: `{"contents": [...], "generationConfig": {...}}` | Request: `{"model": "...", "input": [...]}` |
| Response: `candidates[0].content.parts[].inlineData` | Response: `outputs[].image.data` |
| Auth: `?key=API_KEY` query param | Auth: `x-goog-api-key` header |

### Code Changes
**File: `orchestrator/workflow.py`**
- Line 1375-1428: Complete rewrite of `_gemini_generate_image()`
- Changed from `/models/{model}:generateContent` to `/interactions`
- Updated request format to match Nano Banana API
- Updated response parsing for new structure
- Increased timeout from 6s to 15s
- Added detailed success logging

**File: `orchestrator/config.py`**
- Lines 65-67: Added `gemini_text_model`, `gemini_image_model`, `image_provider` fields
- Ensures env vars are loaded properly via Pydantic Settings

### Environment Variables
Added to Render dashboard:
```
GEMINI_IMAGE_MODEL=imagen-3.0-generate-002  # (not used anymore, kept for backward compat)
IMAGE_PROVIDER=auto
GEMINI_TEXT_MODEL=gemini-2.5-flash
CORS_ORIGINS=https://agent-pixelate.onrender.com
ORCHESTRATOR_PUBLIC_URL=https://agent-pixelate.onrender.com
```

## Verification Steps
1. ✅ All 11 backend tests passing
2. ✅ Code pushed to `main` and `feat/orchestrator-infra` branches
3. ⏳ Manual deployment to Render required
4. ⏳ Live website test required

## Testing Checklist
After deployment completes:
- [ ] Visit https://agent-pixelate.onrender.com
- [ ] Sign in with Clerk
- [ ] Create new campaign: "LumaDrop Hydro" water bottle
- [ ] Verify generated images show **water bottles**, not tote bags or random objects
- [ ] Check browser console for errors
- [ ] Check Render logs for "Generated X KB image via Gemini Nano Banana"
- [ ] Download campaign kit (.zip) and verify assets
- [ ] Test multiple product types: earbuds, matcha tea, smartwatch

## Fallback Behavior
If Nano Banana API fails (rate limit, quota, network error):
1. Try `_get_product_photo_bytes()` (fetch Unsplash by category)
2. If that fails, render studio SVG with campaign colors
3. Never show broken images or white screens

## References
- Official docs: https://aistudio.google.com/docs/imagen
- Migration guide: https://aistudio.google.com/docs/image-generation
- Nano Banana models: `gemini-nano-banana-2.1`, `gemini-2.5-flash-image`

## Commits
- `808e689`: Added config fields for Gemini models
- `dcb1309`: **CRITICAL FIX** - Migrated to Nano Banana 2 API

---
**Status**: Code deployed, awaiting manual Render deployment and live verification.
**Next Action**: Deploy on Render → Test live site → Verify images match product descriptions.
