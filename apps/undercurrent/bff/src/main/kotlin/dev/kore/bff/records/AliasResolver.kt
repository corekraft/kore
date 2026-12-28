package dev.kore.bff.records

import java.math.BigInteger
import java.nio.ByteBuffer
import java.security.SecureRandom

enum class SubjectKind(
    val wire: String,
    val onClosedList: Boolean = false,
) {
    SERVICE("service", onClosedList = true),
    AGENT("agent", onClosedList = true),
    LANE("lane", onClosedList = true),
    FEATURE("feature", onClosedList = true),
    IDEA("idea", onClosedList = true),
    PLAN("plan", onClosedList = true),
    STEP("step", onClosedList = true),
    DATABASE("database", onClosedList = true),
    BACKUP("backup", onClosedList = true),
    DRILL("drill", onClosedList = true),
    PRODUCT("product", onClosedList = true),
    DOMAIN("domain", onClosedList = true),
    CAPABILITY("capability", onClosedList = true),
    PLANSTEP("planstep"),
    FLAG("flag"),
    UPTIMEDAY("uptimeday"),
    ACTIVATION("activation"),
    MANDATES("mandates"),
    PLATFORM_CARDS("platformcards"),
    FACTORY("factory"),
}

enum class AliasKind(val wire: String) {
    IDEAFILE("ideafile"),
    PLANFILE("planfile"),
    FLAGNAME("flagname"),
    TICKET("ticket"),
    TITLE("title"),
}

enum class ChangeKind(val wire: String) {
    CREATED("created"),
    CHANGED("changed"),
    STATE_CHANGED("stateChanged"),
    DROPPED("dropped"),
    REPLACED("replaced"),
}

data class Alias(
    val kind: AliasKind,
    val name: String,
)

data class Observation(
    val service: String,
    val kind: SubjectKind,
    val aliases: List<Alias>,
    val splitFrom: String? = null,
) {
    init {
        require(service.isNotBlank() && ':' !in service) {
            "The service `$service` cannot be part of a subject key. " +
                "Use a name with no colon and no blank, such as `undercurrent`."
        }
        require(aliases.isNotEmpty()) {
            "The observation of `$service` names no alias, so nothing could find its key again. " +
                "Pass at least one alias, such as a title or an idea file name."
        }
    }
}

interface SubjectStore {
    fun subjectOf(alias: Alias): String?

    fun isLive(subjectKey: String): Boolean

    fun insertSubject(subjectKey: String)

    fun linkAlias(
        alias: Alias,
        subjectKey: String,
    )

    fun recordChange(
        subjectKey: String,
        kind: ChangeKind,
        fields: Map<String, String>,
    )
}

class AliasConflictException(message: String) : RuntimeException(message)

class AliasResolver(
    private val store: SubjectStore,
    private val mintUlid: () -> String = ::newUlid,
) {
    fun resolve(observation: Observation): String {
        val known = observation.aliases.distinct().associateWith { store.subjectOf(it) }
        val live = known.values.filterNotNull().distinct().filter { store.isLive(it) }
        if (live.size > 1) {
            throw AliasConflictException(
                "The aliases of this observation name ${live.size} live subjects: ${live.joinToString()}. " +
                    "Drop the subject that is no longer observed with AliasResolver.drop, then resolve again."
            )
        }
        val key = live.singleOrNull() ?: mint(observation)
        known.forEach { (alias, subjectKey) -> if (subjectKey == null) store.linkAlias(alias, key) }
        return key
    }

    fun drop(subjectKey: String) {
        require(store.isLive(subjectKey)) {
            "No live subject has the key $subjectKey, so it cannot be dropped. " +
                "Resolve an observation to get the key of a live subject."
        }
        store.recordChange(subjectKey, ChangeKind.DROPPED, emptyMap())
    }

    private fun mint(observation: Observation): String {
        val key = "${observation.service}:${observation.kind.wire}:${mintUlid()}"
        store.insertSubject(key)
        val fields = observation.splitFrom?.let { mapOf(SPLIT_FROM to it) }.orEmpty()
        store.recordChange(key, ChangeKind.CREATED, fields)
        return key
    }

    private companion object {
        const val SPLIT_FROM = "splitFrom"
    }
}

private const val CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
private const val ULID_LENGTH = 26
private const val BITS_PER_CHAR = 5
private const val CHAR_MASK = 0x1F
private const val TIME_BYTES = 6
private const val RANDOM_BYTES = 10

private fun newUlid(): String = ulidOf(System.currentTimeMillis(), SecureRandom())

internal fun ulidOf(
    epochMillis: Long,
    random: SecureRandom,
): String {
    val time = ByteBuffer.allocate(Long.SIZE_BYTES).putLong(epochMillis).array()
    val timeBytes = time.copyOfRange(Long.SIZE_BYTES - TIME_BYTES, Long.SIZE_BYTES)
    val entropy = ByteArray(RANDOM_BYTES).also(random::nextBytes)
    val value = BigInteger(1, timeBytes + entropy)
    return String(
        CharArray(ULID_LENGTH) { index ->
            val shift = BITS_PER_CHAR * (ULID_LENGTH - 1 - index)
            CROCKFORD[value.shiftRight(shift).toInt() and CHAR_MASK]
        }
    )
}
