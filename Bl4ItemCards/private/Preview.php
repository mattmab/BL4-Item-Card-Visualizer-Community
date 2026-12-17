<?php
declare(strict_types=1);
require_once __DIR__.'/Inventory.php';
require_once __DIR__.'/lib.php';
require_once __DIR__.'/CardTiles.php';
require_once __DIR__.'/BrowserModel.php';
require_once __DIR__.'/PartInspector.php';
final class Preview {
 static function decode(string $input):string {
  $s=trim($input," \r\n\t");
  if(strlen($input)>16384 || !$s)throw new InvalidArgumentException('size');
  if(str_starts_with($s,'@U')){
   if(strlen($s)>4096)throw new InvalidArgumentException('alphabet');
   $original=$s;
   $s=str_replace(['\\~','\\_','\\&'],['~','_','&'],$s);
   if( strspn($s,Base85::CHARSET)!==strlen($s))throw new InvalidArgumentException('alphabet');
   $bytes=Base85::decode($s);
   if(Base85::encode($bytes)!==$s)throw new InvalidArgumentException('noncanonical-base85');
   [$item,,$error]=Serial::deserialize($bytes);
   if($error || !$item)throw new InvalidArgumentException('binary');
   // Some catalog exporters pad the last Base85 word to four bytes.
   $raw=Serial::serialize($item);
   if($original!==$s&&$raw!==$bytes)throw new InvalidArgumentException("binary");
   if($raw!==$bytes && $raw.str_repeat(chr(0),(-strlen($raw))&3)!==$bytes)
    throw new InvalidArgumentException('binary');
   $s=trim($item->toString());
  }
  if(!preg_match('/^[0-9, |{}\[\]:".A-Za-z_\r\n\t-]+$/D',$s) || substr_count($s,'{')>1024 ||
     preg_match('/\d{11}/',$s))throw new InvalidArgumentException('syntax');
  $d=unpackItem($s);
  $tokens=static function($v){preg_match_all('/"[^"]*"|\d+|\S/',$v,$matches);return $matches[0];};
  if($tokens($d)!==$tokens($s) || !preg_match('/^\d+, \d+, \d+, \d+\|/',$d) || !str_contains($d,'{'))
    throw new InvalidArgumentException('structure');
  return $d;
 }
 static function inspect(Inventory $i,string $d,?array &$diagnostic=null,bool $projected=false):array {
  return $i->readSnapshot(static function()use($i,$d,&$diagnostic,$projected){
   return self::inspectSnapshot($i,$d,$diagnostic,$projected);
  });
 }
 private static function inspectSnapshot(Inventory $i,string $d,?array &$diagnostic,bool $projected):array {
  $item=self::evaluateItem($i,$d,$diagnostic,$projected);
  $fields=array_column($item['properties'],null,'label');
  $damage=$fields['Damage']??[];
  $shots=$item['tiles'][0]['cycleShots']??null;
  unset($item['tiles'][0]['cycleShots']);
  $hit=$damage['value']??$damage['estimate']??null;
  $total=$shots>0&&is_numeric($hit)&&$hit>0&&!preg_match('/[×x]/u',$damage['display'])?$shots*$hit:null;
  $updated=[];
  foreach($item['properties'] as &$f){
   $before=$f['display']??null;
   CardNumbers::large($f,$total,$item['identity']['type']??null);
   if(($f['display']??null)!==$before||isset($f['nonFinite']))$updated[$f['label']]=$f;
  }
  unset($f);
  foreach($item['tiles'] as &$tile){
   $f=$updated[$tile['label']]??null;
   if(!$f)continue;
   $tile[isset($tile['preview'])?'preview':'text']=$f['display'];
   foreach(['value','estimate','nonFinite','displayOverflow'] as $key)if(array_key_exists($key,$f))$tile[$key]=$f[$key];
  }
  return $item;
 }
 private static function evaluateItem(Inventory $i,string $d,?array &$diagnostic=null,bool $projected=false):array {
  $r=$i->modifiers()->resolve($d);
  if(empty($r['model']['inventory']))throw new InvalidArgumentException('inventory');
  $name=$i->naming()->resolve($r,trim(explode(',',$d)[2])==='1');
  if($diagnostic!==null){
   $diagnostic=['titles'=>$name['titles'],'strategy'=>$name['strategy'],'composition'=>$r['model']['composition']];
   $diagnostic['behaviors']=[];
   foreach($r['aspects'] as $a){
    $v=$a['value'];if(empty($v->behavior))continue;
    $diagnostic['behaviors'][]=['source'=>$a['part'],'mode'=>$v->usemodetag??null,'mask'=>$v->usemodebitmask??null,
     'priority'=>$v->selectionpriority??null,'type'=>$v->behavior->structtype??null,'damage'=>$v->behavior->damage??null];
   }
  }
  $effects=[];$level=$r['level'];
  $ui=$i->presentation(); $rows=$ui->rows($r,$level); foreach($rows as $row){
   $effects[]=array_intersect_key($row,array_flip(['group','icon','template','partialText','priority','slotOrder','decision','missing','ref','visibility','rule','display','cookedText','textState','sourceParts','activity','note']));
  }
  $trace=[];$tiles=CardTiles::build($i,$r,$ui,$rows,$name,$trace);
  $header=['headerKind'=>(int)explode(',',$d)[2]];
  if($level===null)$header['unresolved']=['Item level unavailable'];
  $result=$header+PartInspector::project($r,$trace)+BrowserModel::make($r,$name,$tiles,$effects,$ui)+['version'=>$i->version(),'decoded'=>$d,'name'=>$name['name'],'level'=>$level,'tiles'=>$tiles,'stats'=>$effects];
  // A single bounded display projection. The full trace and legality remain untouched.
  $c=$r['model']['composition']['candidates'];
  if($projected||count($c)<2||!str_starts_with($result['identity']['type']??'','weapon_')||count($r['model']['parts'])>1024||$r['model']['inventory']['unresolved'])return $result;
  $blocks=[];$n=0;
  foreach($r['model']['parts'] as $part){
   if(count($part['candidates'])!==1)return $result;
   if(isset($c[$n])&&$part['scope']===$c[$n]['scope']&&strcasecmp($part['candidates'][0]['key'],$c[$n]['key'])===0){
    if($n++>0)continue;
   }
   $blocks[]='{'.$part['block'].'}';
  }
  if($n!==count($c))return $result;
  $projection=substr($d,0,strpos($d,'{')).implode(' ',$blocks).'|';
  unset($r,$rows,$trace,$ui,$name);
  $trial=self::evaluateItem($i,$projection,projected:true);
  if(empty($trial['identity']['rarity']))return $result;
  $result['identity']['rarity']??=$trial['identity']['rarity'];
  $indices=array_flip(array_column($result['properties'],'label'));
  foreach($trial['properties'] as $q){
   $key=$q['label'];
   $banner=in_array($key,['Fire damage','Shock damage','Radiation damage','Corrosive damage','Cryo efficiency','Elemental chance'],true);
   if($banner&&!isset($indices[$key]))continue;
   if(!$banner&&!in_array($key,['Name','Damage','DPS','Accuracy','Magazine','Reload','Fire rate','Critical damage','Damage radius'],true))continue;
   $idx=$indices[$key]??count($result['properties']);
   if(($result['properties'][$idx]['display']??'Unresolved')!=='Unresolved')continue;
   $display=preg_replace('/^≈/u','',$q['display']??'');
   if(!$display||str_contains($display,'Unresolved')||$display==='-')continue;
   $estimate=$key==='Name'?$display:($q['estimate']??$q['value']??$display);
   $assumption=trim('Uses the first encoded composition for scaling and naming. '.($q['assumption']??''));
   $result['properties'][$idx]=['label'=>$key,'display'=>'≈'.$display,'full'=>'≈'.preg_replace('/^≈/u','',$q['full']??$display),'value'=>null,'status'=>'unresolved','resolution'=>'estimated','estimate'=>$estimate,'assumption'=>$assumption]+array_intersect_key($q,['projectiles'=>true]);
   foreach($result['tiles'] as &$tile)if($tile['label']===$key){
    $tile['preview']=$tile['full']='≈'.$display;$tile['estimate']=$estimate;$tile['resolution']='estimated';$tile['assumption']=$assumption;
   }
   unset($tile);
  }
  return $result;
 }
}




