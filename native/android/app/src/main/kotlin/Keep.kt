package tw.zoare.mall

import android.app.Application
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

/** 大腦存在手機裡的東西（購物車、我的最愛、我的商城…）：一樣一個檔。登入的鑰匙先用手機自己的保險箱（Keystore）鎖過才寫進去，檔案被搬走也打不開 */
internal class Keep(app: Application) {
    private val box = File(app.filesDir, "shelf-shop").apply { mkdirs() }
    private val secrets = setOf("zo_t")
    private fun at(key: String) = File(box, MessageDigest.getInstance("SHA-256").digest(key.toByteArray()).joinToString("") { "%02x".format(it) } + ".json")

    fun all(): Map<String, String> {
        val out = HashMap<String, String>()
        for (f in box.listFiles { f -> f.name.endsWith(".json") }.orEmpty()) try {
            val o = JSONObject(f.readText()); val k = o.getString("k"); val v = o.getString("v")
            (if (o.optBoolean("locked")) unlock(v) else v)?.let { out[k] = it }
        } catch (_: Exception) {}          // 那一個檔壞了：別的還是要讀得到
        return out
    }
    fun put(key: String, value: String?) {
        val f = at(key); if (value == null) { f.delete(); return }
        val locked = if (key in secrets) lock(value) else null
        // 先寫好新的再換上去：寫到一半沒電，舊的還在
        val new = File(box, f.name + ".new"); new.writeText(JSONObject().put("k", key).put("v", locked ?: value).put("locked", locked != null).toString()); new.renameTo(f)
    }

    private fun key(): SecretKey {
        val all = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }; (all.getKey("zoare", null) as? SecretKey)?.let { return it }
        val how = KeyGenParameterSpec.Builder("zoare", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply { init(how) }.generateKey()
    }
    /** 有的手機保險箱是壞的：鎖不起來就照一般的檔存（別的 app 一樣讀不到），不要害客人每次打開都要重新登入 */
    private fun lock(s: String): String? = try { val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key()); Base64.encodeToString(c.iv + c.doFinal(s.toByteArray()), Base64.NO_WRAP) } catch (_: Exception) { null }
    private fun unlock(s: String): String? = try { val b = Base64.decode(s, Base64.NO_WRAP); val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12)); String(c.doFinal(b, 12, b.size - 12)) } catch (_: Exception) { null }
}
