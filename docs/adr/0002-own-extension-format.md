# Власний формат розширень, схожий на VS Code

Маніфест `extension.json` повторює `contributes` VS Code там, де це дані (мови, граматики,
сніпети, теми), і додає `languageServers`, `runners`, `localizations`. JavaScript працює у Web
Worker з невеликим API `nub`. Сумісність із готовими розширеннями VS Code вимагала б їхнього
extension host на Node і величезного API, а це суперечить легкому ядру.
