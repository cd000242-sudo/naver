/** One thing of the look as the collected material tells it. Empty strings are things nobody wrote. */
export interface WornPiece {
  /** "겉옷", "신발". */
  readonly part: string;
  /** Colour, stuff and kind: "회색 울 롱코트". */
  readonly what: string;
  readonly brand: string;
  /** The brand in its other spellings: LEMAIRE, 르메르. */
  readonly spellings: readonly string[];
  readonly name: string;
  /** As the material states them. */
  readonly price: string;
  readonly place: string;
  /** What to type for something like it. */
  readonly like: string;
}

/** Something that can be bought today. */
export interface Offer {
  readonly name: string;
  readonly price: number;
  /** Where the sellers begin, not one seller's price. */
  readonly from: boolean;
  readonly place: string;
  readonly oversea: boolean;
  readonly image: string;
  readonly page: string;
}

export interface OutfitPiece extends WornPiece {
  /** The very product. */
  readonly same: readonly Offer[];
  /** Something that looks like it. */
  readonly alike: readonly Offer[];
}

export interface OutfitFinds {
  /** Which look this is: "8월 27일 싱가포르 출국". '' when the post is about clothes in general. */
  readonly look: string;
  /** "2027년 1월 2일": the day the prices were read. */
  readonly readOn: string;
  readonly pieces: readonly OutfitPiece[];
}
