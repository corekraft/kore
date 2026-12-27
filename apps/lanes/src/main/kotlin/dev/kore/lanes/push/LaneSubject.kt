package dev.kore.lanes.push

import tools.jackson.databind.json.JsonMapper

data class LaneSubject(
    val product: String,
    val observedAt: String,
    val stations: LaneStations,
    val requests: List<LaneRequest>,
    val fieldsReadAt: String? = null,
    val currentWork: LaneList<LaneItem>? = null,
    val blockers: LaneList<LaneBlocker>? = null,
    val asks: LaneList<LaneItem>? = null,
    val pullRequests: LaneList<LaneItem>? = null,
) {
    fun toJson(): String {
        val body =
            linkedMapOf<String, Any?>(
                "schemaVersion" to 1,
                "kind" to "lane",
                "product" to product,
                "observedAt" to observedAt,
                "stations" to stations.toMap(),
                "requests" to requests.map { it.toMap() },
            )
        fieldsReadAt?.let { body["fieldsReadAt"] = it }
        currentWork?.let { body["currentWork"] = it.toMap(LaneItem::toMap) }
        blockers?.let { body["blockers"] = it.toMap(LaneBlocker::toMap) }
        asks?.let { body["asks"] = it.toMap(LaneItem::toMap) }
        pullRequests?.let { body["pullRequests"] = it.toMap(LaneItem::toMap) }
        return MAPPER.writeValueAsString(body)
    }

    private companion object {
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
}

data class LaneList<T>(
    val total: Int,
    val items: List<T>,
) {
    fun toMap(itemMap: (T) -> Map<String, Any?>): Map<String, Any?> =
        linkedMapOf(
            "total" to total,
            "items" to items.map(itemMap),
        )
}

data class LaneItem(
    val title: String,
    val link: String,
) {
    fun toMap(): Map<String, Any?> =
        linkedMapOf(
            "title" to title,
            "link" to link,
        )
}

data class LaneBlocker(
    val title: String,
    val link: String,
    val blockerLink: String,
    val blockerProduct: String,
) {
    fun toMap(): Map<String, Any?> =
        linkedMapOf(
            "title" to title,
            "link" to link,
            "blockerLink" to blockerLink,
            "blockerProduct" to blockerProduct,
        )
}

data class LaneStations(
    val received: Int,
    val grilling: Int,
    val specced: Int,
    val delivering: Int,
    val live: Int,
) {
    fun toMap(): Map<String, Int> =
        linkedMapOf(
            "received" to received,
            "grilling" to grilling,
            "specced" to specced,
            "delivering" to delivering,
            "live" to live,
        )
}

data class LaneRequest(
    val key: String,
    val title: String,
    val link: String,
    val station: String,
    val spendCents: Long?,
    val currency: String?,
    val band: String,
    val sign: String,
) {
    init {
        require((spendCents == null) == (currency == null)) {
            "spendCents and currency are null together. Set both to null, or give both a value, then push again."
        }
    }

    fun toMap(): Map<String, Any?> =
        linkedMapOf(
            "key" to key,
            "title" to title,
            "link" to link,
            "station" to station,
            "spendCents" to spendCents,
            "currency" to currency,
            "band" to band,
            "sign" to sign,
        )
}
