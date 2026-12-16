<?php
declare(strict_types=1);
// Supply tiny local textures to the GD cache. Never open the game database.
require_once __DIR__.'/../../Bl4ItemCards/private/GdCard.php';
function tile(int $rgb):GdImage{
 $tile=imagecreatetruecolor(8,8);
 imagefilledrectangle($tile,0,0,7,7,$rgb);
 return $tile;
}
$frame='item_card/assets/ui_art_assets/item_card_passive_icon_container.png';
$glyph='corpo_hacker_icons/passives/loveless_passive_green_01.png';
$other='skill_icons/passives/example_green_01.png';
$start=new ReflectionMethod(GdSurface::class,'start');
$assets=new ReflectionProperty(GdSurface::class,'assets');
$surface=new ReflectionProperty(GdSurface::class,'im');
$draw=new ReflectionMethod(GdCard::class,'skillBadge');
foreach([49,78] as $side){
 foreach([
  ['branch_assimilation_02',0xaa3927,0xdb834e],
  ['trunk_hackandslash',0x2e6ea4,0x3cafae],
  ['trunk_virology',0x2e765f,0x7dcd75],
 ] as [$tree,$back,$ink]){
  $card=new GdCard();
  $start->invoke($card,100,1);
  $cache=["$frame|$back|1"=>tile($back),"$glyph|$ink|1"=>tile($ink),
          "$glyph||1"=>tile(0xffffff),"$other||1"=>tile(0xabcdef)];
  $assets->setValue($card,$cache);
  $key="Progress_Corpohacker_$tree,example";
  $color=$draw->invoke($card,$glyph,$key,0,0,$side);
  $im=$surface->getValue($card);
  if($color!==$ink||imagecolorat($im,2,2)!==$back||imagecolorat($im,30,30)!==$ink)
   throw new RuntimeException("Bad layers for $tree at $side");
  $draw->invoke($card,$other,$key,100,0,$side);
  $draw->invoke($card,$glyph,'unknown,example',200,0,$side);
  if(imagecolorat($im,102,2)!==0xabcdef||imagecolorat($im,202,2)!==0xffffff)
   throw new RuntimeException('Unexpected change to pre-framed or unbound art');
 }
}
echo "Skill badge checks passed\n";
