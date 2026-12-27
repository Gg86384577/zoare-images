package tw.zoare.mall

import androidx.compose.runtime.Immutable
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.*
import kotlinx.serialization.serializer

// 有兩種樣子的那幾頁：先看是哪一種，再照那一種讀（iPhone 版寫在 Models/Orders.swift、Mine.swift）

abstract class Read<T>(name: String) : KSerializer<T> {
    override val descriptor: SerialDescriptor = buildClassSerialDescriptor("tw.zoare.$name")
    override fun serialize(encoder: Encoder, value: T) = error("只讀不寫")
    override fun deserialize(decoder: Decoder): T { val d = decoder as JsonDecoder; return read(d.decodeJsonElement().jsonObject, d.json) }
    abstract fun read(o: JsonObject, j: Json): T
}
private fun JsonObject.has(k: String) = this[k] != null && this[k] != JsonNull
private inline fun <reified A> JsonObject.get(j: Json, k: String): A? = if (has(k)) j.decodeFromJsonElement(serializer<A>(), getValue(k)) else null

/** 有的頁可能找不到（訂單不見了、商品下架了）：找不到只有 gone 一句話，找得到就整份都有 */
@Serializable(MaybeRead::class) @Immutable data class Maybe<T>(val gone: String?, val it: T?)
class MaybeRead<T>(private val inner: KSerializer<T>) : Read<Maybe<T>>("Maybe") { override fun read(o: JsonObject, j: Json) = o.get<String>(j, "gone").let { Maybe(it, if (it == null) j.decodeFromJsonElement(inner, o) else null) } }
/** 購物車：空的只有 empty 和 hot；有東西就是一整張 Cart */
@Serializable(CartRead::class) @Immutable data class CartPage(val pg: String, val unseen: String?, val empty: Words?, val hot: List<Card>?, val full: Cart?)
object CartRead : Read<CartPage>("CartPage") { override fun read(o: JsonObject, j: Json) = o.get<Words>(j, "empty").let { CartPage(o.get<String>(j, "pg") ?: "jp", o.get(j, "unseen"), it, o.get<List<Card>>(j, "hot"), if (it == null) j.decodeFromJsonElement(Cart.serializer(), o) else null) } }
/** 結帳：還不能結帳只有 blocked；可以就是一整份 Checkout */
@Serializable(CheckoutRead::class) @Immutable data class CheckoutPage(val line: String, val blocked: List<String>?, val form: Checkout?)
object CheckoutRead : Read<CheckoutPage>("CheckoutPage") { override fun read(o: JsonObject, j: Json) = o.get<List<String>>(j, "blocked").let { CheckoutPage(o.get<String>(j, "line") ?: "", it, if (it == null) j.decodeFromJsonElement(Checkout.serializer(), o) else null) } }
/** 會員那一頁：賣方案的 app 是比一比、選方案（plans）；不賣的只說他現在的會員怎麼樣（mine） */
@Serializable(MemberRead::class) @Immutable data class MemberPage(val mine: MyPass?, val plans: Member?)
object MemberRead : Read<MemberPage>("MemberPage") { override fun read(o: JsonObject, j: Json) = o.get<MyPass>(j, "mine").let { MemberPage(it, if (it == null) j.decodeFromJsonElement(Member.serializer(), o) else null) } }
