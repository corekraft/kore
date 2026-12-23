package dev.kore.lanes.push

import tools.jackson.databind.json.JsonMapper

data class LaneSubject(
    val product: String,
    val observedAt: String,
    val stations: LaneStations,
    val requests: List<LaneRequest>,
) {
    fun toJson(): String =
        MAPPER.writeValueAsString(
            linkedMapOf(
                "schemaVersion" to 1,
                "kind" to "lane",
                "product" to product,
                "observedAt" to observedAt,
                "stations" to stations.toMap(),
                "requests" to requests.map { it.toMap() },
            ),
        )

    private companion object {
        val MAPPER: JsonMapper = JsonMapper.builder().build()
    }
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
