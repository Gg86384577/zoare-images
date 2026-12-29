package tw.zoare.mall

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.media.ExifInterface
import android.os.Build
import android.util.Base64
import androidx.compose.ui.graphics.asImageBitmap
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** 把圖解開，解開的時候就縮到長邊 px；手機橫著拍的照片會轉正 */
internal fun decode(bytes: ByteArray, px: Int): Bitmap? {
    if (Build.VERSION.SDK_INT >= 28) return ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { d, info, _ ->
        val k = px / max(info.size.width, info.size.height).toFloat(); if (k < 1) d.setTargetSize(max(1, (info.size.width * k).roundToInt()), max(1, (info.size.height * k).roundToInt()))
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE          // 影子、壓縮都要讀得到每一點的顏色
    }
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o); val long = max(o.outWidth, o.outHeight); if (long <= 0) return null
    o.inJustDecodeBounds = false; o.inSampleSize = 1; while (long / (o.inSampleSize * 2) >= px) o.inSampleSize *= 2
    val im = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o) ?: return null; val k = min(1f, px / max(im.width, im.height).toFloat())
    val turn = try { when (ExifInterface(bytes.inputStream()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) { 3 -> 180f; 6 -> 90f; 8 -> 270f; else -> 0f } } catch (_: Exception) { 0f }
    return if (k == 1f && turn == 0f) im else Bitmap.createBitmap(im, 0, 0, im.width, im.height, Matrix().apply { postScale(k, k); postRotate(turn) }, true)
}

/** 用途不一樣、大小也不一樣（跟 iPhone 版 Photo.swift 同一張表）：招牌裁成正方形、封面寬一點、商品整張留著、許願的給老闆看清楚。ratio＝寬 ÷ 高，0 就是不裁 */
private class Sort(val ratio: Float, vararg val sides: Int)
private val SORTS = mapOf("logo" to Sort(1f, 320, 240, 180), "cover" to Sort(1.5f, 960, 800, 640, 480), "item" to Sort(0f, 720, 600, 480, 360), "wish" to Sort(0f, 1000, 800, 600, 420))

/** 從中間裁好，長邊一級一級縮小、一點一點壓，直到放得下 most 個字。去背的圖先鋪白，不然會變黑底。壓不到就給空的 */
internal fun shrink(im: Bitmap, kind: String, most: Int): Photo {
    val s = SORTS[kind] ?: SORTS.getValue("item"); val w = im.width.toFloat(); val h = im.height.toFloat(); val want = if (s.ratio > 0) s.ratio else w / h; val cw = min(w, h * want); val ch = min(h, w / want)
    val from = Rect(((w - cw) / 2).roundToInt(), ((h - ch) / 2).roundToInt(), ((w + cw) / 2).roundToInt(), ((h + ch) / 2).roundToInt())
    for (side in s.sides) {
        val k = min(1f, side / max(cw, ch)); val tw = max(1, (cw * k).roundToInt()); val th = max(1, (ch * k).roundToInt())
        // 一次縮太多會有鋸齒：一半一半縮，最後一步才到要的大小
        var step = im; var cut = from; while (cut.width() > tw * 2 && cut.height() > th * 2) { val half = Bitmap.createBitmap(cut.width() / 2, cut.height() / 2, Bitmap.Config.ARGB_8888); paint(half, step, cut); step = half; cut = Rect(0, 0, half.width, half.height) }
        val small = Bitmap.createBitmap(tw, th, Bitmap.Config.ARGB_8888); paint(small, step, cut)
        for (q in intArrayOf(82, 72, 60, 48)) { val out = ByteArrayOutputStream(); small.compress(Bitmap.CompressFormat.JPEG, q, out); val url = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP); if (url.length <= most) return Photo(small.asImageBitmap(), url) }
    }
    return Photo(null, "")
}
private fun paint(on: Bitmap, im: Bitmap, cut: Rect) = Canvas(on).run { drawColor(Color.WHITE); drawBitmap(im, cut, Rect(0, 0, on.width, on.height), Paint(Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)) }
