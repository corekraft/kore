package dev.kore.bff.records

object SubjectKindCheck {
    private val closedList: List<SubjectKind> = SubjectKind.entries.filter { it.onClosedList }

    fun kindOf(wire: String): SubjectKind =
        requireNotNull(closedList.firstOrNull { it.wire == wire }) {
            "No subject kind named `$wire`. Use one of: ${closedList.joinToString(", ") { it.wire }}."
        }
}
