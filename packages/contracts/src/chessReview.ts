import * as Schema from "effect/Schema";

const target = Schema.String.check(
  Schema.isPattern(
    /^(?:[a-h][1-8]|file-[a-h]|rank-[1-8]|(?:diagonal|arrow)-[a-h][1-8]-[a-h][1-8])$/,
  ),
).annotate({
  description:
    "Coordenada algebraica, file- seguido de columna, rank- seguido de fila, o diagonal-/arrow- seguido de origen y destino separados por guion.",
});

export const ChessReviewMarks = Schema.Array(
  Schema.Struct({
    label: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(180)),
    color: Schema.Literals(["amber", "blue", "green", "red", "purple"]),
    targets: Schema.Array(target).check(Schema.isMinLength(1), Schema.isMaxLength(64)),
  }),
).check(Schema.isMaxLength(24));
