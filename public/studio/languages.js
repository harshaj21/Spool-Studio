export const codes = ["af", "am", "ar", "as", "az", "ba", "be", "bg", "bn", "bo", "br", "bs", "ca", "cs", "cy", "da", "de", "el", "en", "es", "et", "eu", "fa", "fi", "fo", "fr", "gl", "gu", "haw", "ha", "he", "hi", "hr", "ht", "hu", "hy", "id", "is", "it", "ja", "jw", "ka", "kk", "km", "kn", "ko", "la", "lb", "ln", "lo", "lt", "lv", "mg", "mi", "mk", "ml", "mn", "mr", "ms", "mt", "my", "ne", "nl", "nn", "no", "oc", "pa", "pl", "ps", "pt", "ro", "ru", "sa", "sd", "si", "sk", "sl", "sn", "so", "sq", "sr", "su", "sv", "sw", "ta", "te", "tg", "th", "tk", "tl", "tr", "tt", "uk", "ur", "uz", "vi", "yi", "yo", "zh"];
const names = new Intl.DisplayNames(["en"], {type:"language"});
export const langs = Object.fromEntries(codes.map(c=>[c,c==="jw"?"Javanese":names.of(c)]));
langs.auto="Auto-detect · any supported language or mix";

export const cloudCodes = "af am ar hy as az be bn bs bg my ca km hr cs da nl en et fa fi fr gl ka de el gu ha he hi hu is id it ja kk kn ko ky lv ln lt mk ms ml mt mn mr ne no pa pl pt ro ru sr sd sk sl es sw sv tg te th tr uk uz vi jw zh tl or ceb kea yue".split(" ");
Object.assign(langs,{or:"Odia",ceb:"Cebuano",kea:"Cape Verdean Creole",yue:"Cantonese",tl:"Filipino"});

langs.mix = "Mixed languages (auto-detect)"; // legacy archive label
