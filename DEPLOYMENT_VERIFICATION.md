# Deployment Verification - Nano Banana 2 Fix

## Current Status (2026-11-30 15:53 UTC)
- ❌ **WRONG VERSION DEPLOYED**: Health endpoint missing `image_api` field
- ⏳ **WAITING FOR**: Auto-deployment of commits `f000ed7` + `f8faccb`
- 🎯 **GOAL**: Deploy Nano Banana 2 API and verify water bottle images work

---

## Step 1: Verify Deployment Version (1 min)

### Check Health Endpoint
Open in browser: https://agent-pixelate.onrender.com/health

**Expected response (when correctly deployed):**
```json
{
  "status": "ok",
  "image_api": "gemini-nano-banana-2.1",   ← THIS FIELD MUST EXIST
  "gemini_configured": true,
  "version": "1.0.0",
  ...
}
```

**Current (wrong) response:**
```json
{
  "status": "ok",
  "version": "1.0.0",
  "gemini_configured": true,
  ...
  // NO "image_api" field = OLD CODE DEPLOYED
}
```

### If `image_api` field is MISSING:
1. Go to https://dashboard.render.com/
2. Find "agent-pixelate" service
3. Check "Events" tab - should show "Deploy started" for commit `f8faccb`
4. Wait 5-10 minutes for build to complete
5. Re-check `/health` endpoint

---

## Step 2: Create Fresh Test Campaign (3 min)

**CRITICAL**: Do NOT test old campaigns! Old campaigns have cached stock photos.

### Test Input
1. Go to https://agent-pixelate.onrender.com
2. Sign in
3. Click **"+ NEW RUN"**
4. Fill form:
   - **Product Name**: `HydraFlow Bottle`
   - **Description**: `Self-cleaning UV-C insulated water bottle with Bluetooth temperature tracking`
   - **Brand Tone**: `Minimalist`
   - **Target Audience**: `Eco-conscious athletes`
   - **Campaign Goal**: `Product launch`
   - **Platforms**: Check `Instagram`, `TikTok`
5. Click **"GENERATE CAMPAIGN →"**

### Expected Behavior
- WebSocket connects successfully
- Shows "Visual concepts generating..." progress
- Backend logs show:
  ```
  Generated X KB image via Gemini Nano Banana
  ```
- **Images show WATER BOTTLES** (not tote bags, not random objects!)

### If Images Are STILL Wrong
Check these scenarios:

#### Scenario A: Stock Photos (Tote Bags, Random Objects)
**Cause**: Nano Banana API call failed, fell back to hardcoded Unsplash
**Solution**:
1. Check Render logs for errors:
   ```
   Gemini Nano Banana generation failed
   Gemini Nano Banana model unavailable (HTTP 403)
   ```
2. Verify `GEMINI_API_KEY` is set in Render environment
3. Test API key manually:
   ```bash
   curl -X POST https://generativelanguage.googleapis.com/v1beta/interactions \
     -H "x-goog-api-key: YOUR_KEY" \
     -H "Content-Type: application/json" \
     -d '{"model":"gemini-nano-banana-2.1","input":[{"type":"text","text":"water bottle"}]}'
   ```

#### Scenario B: SVG Placeholders
**Cause**: Image generation completely disabled
**Solution**: Check `self._gemini_image_disabled` flag in workflow logs

#### Scenario C: Old Campaign Data
**Cause**: Viewing cached campaign from before fix
**Solution**: Create NEW campaign with different product name

---

## Step 3: Verify Image Quality (1 min)

### Download Campaign Assets
1. After generation completes, click **"DOWNLOAD KIT (.ZIP)"**
2. Extract ZIP
3. Open `assets/` folder
4. Check images:
   - ✅ Relevant to product description (water bottles)
   - ✅ High resolution (1080px+ width)
   - ✅ JPG or PNG format
   - ✅ NOT Unsplash stock photos

### Image Metadata Check
Right-click image → Properties → Details:
- **Source**: Should NOT contain `unsplash.com` URL
- **Comment**: May contain AI generation metadata

---

## Step 4: Test Multiple Product Categories (5 min)

Create campaigns for each category to ensure fallback logic works:

### Test Cases
| Product | Expected Image Type | Fallback Category |
|---------|-------------------|-------------------|
| `AeroPods Pro` earbuds | Wireless earbuds | audio_earbuds |
| `ZenMatcha Kyoto` ceremonial tea | Matcha tea bowl | matcha_tea |
| `ChronoFit` smartwatch | Fitness tracker | wearable_tech |
| `LunarLamp` desk light | Modern desk lamp | (generic) |

For each:
1. Create new campaign
2. Verify images match product category
3. Check no cross-contamination (earbuds showing teacups, etc.)

---

## Step 5: Backend Logs Verification (Optional)

In Render dashboard → Logs tab, search for:

### Success Indicators
```
Generated 245 KB image via Gemini Nano Banana
Saved visual concept 1/3: HydraFlow Bottle — Hero Launch Spotlight
```

### Failure Indicators
```
Gemini Nano Banana generation failed (ConnectTimeout)
Gemini Nano Banana model unavailable (HTTP 403)
Falling back to studio photo
```

---

## Troubleshooting Matrix

| Symptom | Root Cause | Fix |
|---------|-----------|-----|
| Health endpoint missing `image_api` | Old code deployed | Wait for auto-deploy or manually trigger |
| Images = tote bags | Nano Banana API call failing | Check API key, check logs, test API manually |
| Images = colored SVGs | Tests running (or fallback mode) | Verify not in test environment |
| "LUMADROPHYDRO" campaign wrong | Viewing old cached campaign | Create NEW campaign |
| WebSocket disconnects | Network/CORS issue | Check browser console errors |
| No images generated | Workflow crash | Check Render logs for Python exceptions |

---

## Success Criteria Checklist

- [ ] `/health` endpoint shows `"image_api": "gemini-nano-banana-2.1"`
- [ ] New campaign for "water bottle" shows water bottle images
- [ ] New campaign for "earbuds" shows earbud images
- [ ] Downloaded ZIP contains non-Unsplash images
- [ ] No Python exceptions in Render logs
- [ ] WebSocket streams events successfully
- [ ] Images are high resolution (1080px+)
- [ ] No "404 model not found" errors in logs

---

## Rollback Plan (If Fix Fails)

If Nano Banana API completely fails:
1. Revert to commit `b52a87e` (before image generation changes)
2. Update frontend to show "AI image generation temporarily disabled"
3. Use high-quality stock photos only
4. Add banner: "Custom AI images coming soon"

---

**Current Block**: Waiting for Render auto-deployment of commit `f8faccb`
**ETA**: 5-10 minutes from last push (15:51 UTC)
**Next Check**: 16:05 UTC - verify `/health` shows `image_api` field
