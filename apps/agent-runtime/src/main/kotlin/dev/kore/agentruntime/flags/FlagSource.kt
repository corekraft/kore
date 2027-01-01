package dev.kore.agentruntime.flags

const val SANDBOX_API = "agent-runtime.sandbox-api"
const val WARM_POOL_SUBJECT = "warm-pool"
const val SUBSTRATE = "agent-runtime.substrate"
const val CLUSTER_SUBJECT = "cluster"
const val CALLER_TOKENS = "agent-runtime.caller-tokens"
const val UNKNOWN_FLAGS_WARN = "agent-runtime.unknown-flags-warn"
const val START_WAITS = "agent-runtime.start-waits"
const val CREDENTIAL_FILTER = "agent-runtime.credential-filter"
const val TICKET_WORK = "agent-runtime.ticket-work"
const val TICKET_WORK_PATHS = "agent-runtime.ticket-work-paths"
const val TICKET_WORK_REPEAT = "agent-runtime.ticket-work-repeat"
const val WORK_REFUSED_CODES = "agent-runtime.work-refused-codes"
const val TICKET_WORK_LANES = "agent-runtime.ticket-work-lanes"
const val KEY_SET_TIME_LIMIT = "agent-runtime.key-set-time-limit"
const val SANDBOX_REPORTS = "agent-runtime.sandbox-reports"
const val START_WITH_WORK = "agent-runtime.start-with-work"
const val GRANTS = "agent-runtime.grants"
const val TRANSCRIPT_VOLUME = "agent-runtime.transcript-volume"
const val TRANSCRIPT_DELETION = "agent-runtime.transcript-deletion"

fun interface FlagSource {
    fun isOn(flag: String, subject: String): Boolean
}
