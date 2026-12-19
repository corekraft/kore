package dev.kore.flagger.changes

object ChangeKinds {
    val ALL: Set<String> =
        setOf(
            "declare", "audience", "advance", "return",
            "hold", "release", "import", "retry", "restore", "undo", "stage-record",
        )

    fun requireKnown(kind: String) {
        require(kind in ALL) {
            "No change kind named `$kind`. Use one of: ${ALL.joinToString(", ")}."
        }
    }
}
