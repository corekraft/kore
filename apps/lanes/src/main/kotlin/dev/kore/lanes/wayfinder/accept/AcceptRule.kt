package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody

fun interface AcceptRule {
    fun refusalOf(slice: SliceText): ErrorBody?
}

data class SliceText(val issue: Int, val goal: String, val title: String, val text: String, val files: List<String>, val blockers: List<Int>)

class AcceptRules(private val rules: List<AcceptRule>) {
    fun refusalOf(slice: SliceText): ErrorBody? = rules.mapNotNull { it.refusalOf(slice) }.firstOrNull()
}
