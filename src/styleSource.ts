function base(style: BaseStyle) {
  return {
    id: style.id,
    key: style.key,
    name: style.name,
    description: style.description,
    type: style.type
  };
}

export function styleSource(
  paints: PaintStyle[], texts: TextStyle[], effects: EffectStyle[], animations: CustomAnimationStyle[]
) {
  return {
    paints: paints.map(style => ({ ...base(style), paints: style.paints, boundVariables: style.boundVariables })),
    texts: texts.map(style => ({
      ...base(style),
      fontName: style.fontName,
      fontSize: style.fontSize,
      textDecoration: style.textDecoration,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
      leadingTrim: style.leadingTrim,
      paragraphIndent: style.paragraphIndent,
      paragraphSpacing: style.paragraphSpacing,
      textWrapStyle: style.textWrapStyle,
      listSpacing: style.listSpacing,
      hangingPunctuation: style.hangingPunctuation,
      hangingList: style.hangingList,
      textCase: style.textCase,
      boundVariables: style.boundVariables
    })),
    effects: effects.map(style => ({ ...base(style), effects: style.effects, boundVariables: style.boundVariables })),
    animations: animations.map(style => ({
      ...base(style),
      animationEntries: style.animationEntries.map(entry => ({
        id: entry.id, styleId: entry.styleId, name: entry.name, type: entry.type,
        description: entry.description, duration: entry.duration,
        timelineOffset: entry.timelineOffset, props: entry.props
      }))
    }))
  };
}
