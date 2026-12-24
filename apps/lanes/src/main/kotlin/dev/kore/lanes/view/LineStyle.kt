package dev.kore.lanes.view

object LineStyle {
    val css: String = """
        .line { margin: 0.5em 0; }
        .station { display: inline-block; vertical-align: top; margin-right: 1.5em; }
        .station h2 { font-size: 0.9em; margin: 0 0 0.25em; }
        .dot-cell { display: inline-block; margin-right: 0.6em; text-align: center; }
        .dot { display: inline-block; border: 2px solid; border-radius: 50%; vertical-align: middle; }
        .size-small { width: 8px; height: 8px; }
        .size-medium { width: 14px; height: 14px; }
        .size-large { width: 22px; height: 22px; }
        .colour-green { background: #2e7d32; border-color: #2e7d32; }
        .colour-amber { background: #f9a825; border-color: #f9a825; }
        .colour-red { background: #c62828; border-color: #c62828; }
        .colour-grey { background: #757575; border-color: #757575; }
        .ring-plain { border-style: solid; }
        .ring-double { border-style: double; border-width: 4px; }
        .ring-thick { border-style: solid; border-width: 5px; }
        .ring-dotted { border-style: dotted; border-width: 3px; }
        .sign { font-size: 0.75em; }
    """.trimIndent()
}
