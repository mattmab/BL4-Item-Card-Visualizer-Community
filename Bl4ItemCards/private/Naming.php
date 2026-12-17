<?php
declare(strict_types=1);
final class Naming {
 private PDOStatement $query;
 private ?object $enhancement=null;
 private ?WeaponNames $weapon=null;
 function __construct(private PDO $db,private Inventory $inventory){
  $this->query=$db->prepare('SELECT DISTINCT payload FROM ui_records WHERE ref=? LIMIT 2');
 }
 private function record(string $ref):?object{
  $this->query->execute([strtolower($ref)]);
  $rows=$this->query->fetchAll(PDO::FETCH_COLUMN);
  return count($rows)===1?json_decode($rows[0]):null;
 }
 private static function text(mixed $raw):?string{
  return is_string($raw)?preg_replace('/^[^,]+,\s*[0-9a-f]{32},\s*/i','',$raw):null;
 }
 private function shield(array $r,string $title,bool $mixed=false):?string{
  $table="gbx_ue_data_table'ShieldNameTable'";
  $read=fn($row,$col)=>$r['formula']->lookup((object)['datatable'=>$table,'rowname'=>$row,'columnname'=>$col]);
  $p=$s=$pairs=$extras=[];$imported=false;
  // Generic prefix slots are filled before shield augment groups.
  $words=[];
  foreach($r['aspects'] as $a)foreach($a['value']->prefixpartlist??[] as $ref){
   $row=$this->record($ref);
   if($mixed)$extras[]=preg_match("/^inv_name_part'np_gren_aug_/i",$ref)&&($row->priority??null)==1.5?self::text($row->partname??null):null;
   $words[]=preg_match("/^inv_name_part'np_(gren_stat|repkit_aug)_/i",$ref)&&($row->priority??null)==2&&
    empty($row->requiredmanufacturer)&&empty($row->excludedbasetags)?self::text($row->partname??null):null;
  }
  $n=count($words);
  if($n>=3&&count(array_filter($words))===$n)return implode(' ',[$words[0],$words[$n-1],$words[$n-2],$title]);
  foreach($r['aspects'] as $a){
   $v=$a['value'];
   if(!str_ends_with($v->structtype??'',".InventoryNamingAspect'")||empty($v->datatablerowname))continue;
   $row=strtolower($v->datatablerowname);
   if($row==='ra_frenzy_armor'&&$read($row,'primary')->status==='missing row')continue;
   if(!preg_match('/_(primary|secondary)$/i',$a['part'],$m)){
    if(!$mixed||!preg_match('/^part_(stat_weapon|core)_/i',$row))return null;
    $imported=true;continue;
   }
   if(strtolower($m[1])==='primary')$p[]=$row;else $s[]=$row;
  }
  // Reverse traversal and swap removal preserve the game's surviving slot order.
  for($i=count($p)-1;$i>=0;$i--){
   $j=array_search($p[$i],$s,true);
   if($j===false)continue;
   $pairs[]=$p[$i];
   $p[$i]=$p[count($p)-1];array_pop($p);
   $s[$j]=$s[count($s)-1];array_pop($s);
  }
  if($imported&&(count($p)<3||count($extras)>=3||count(array_filter($extras))!==count($extras)))return null;
  $words=$imported?$extras:[];
  foreach(['primary'=>$p,'secondary'=>$s,'both'=>$pairs] as $role=>$group){
   if(count($words)>=3)break;
   foreach($group as $row){
    $word=self::text($read($row,$role)->value??null);
    if(!$word)return null;
    $words[]=$word;
   }
  }
  return implode(' ',[...$words,$title]);
 }
 private function orderedGrenade(array $r):?string{
 $prior=array_flip(['Default','Low','Medium','High','Ultra','Legendary']);
 $m=$r['model'];
 if($m['composition']['unresolved']||count($m['composition']['candidates'])!==1)return null;
 $leaf=end($r['roots']);
 if(empty($leaf->itembasename)||empty($leaf->manufacturer))return null;
 $tags=[];$titles=$pool=[];$disabled=false;
 foreach($r['parts'] as $p)foreach($p->addtags??[] as $o)foreach($o as $k=>$v)$tags[strtolower($k)]=true;
 foreach($r['aspects'] as $a){
  if(!empty($a['unresolved']))return null;
  $v=$a['value'];if(in_array($v->bdisableprefixes??false,[true,'true'],true))$disabled=true;
  if(($v->structtype??'')!=="Asset'/Script/GbxGame.InventoryNamingAspect'")continue;
  foreach(array_merge($v->titlepartlist??[],$v->prefixpartlist??[])as $ref){
   $def=$this->record($ref);
   if(!$def)return null;
   $word=preg_replace('/^[^,]+,\s*[a-f0-9]{32},\s*/i','',$def->partname??'');
   $priority=$prior[$v->selectionpriority??'Default']??null;
   if(!$word||preg_match('/[{}]/',$word)||!is_numeric($def->priority??null)||!is_int($priority))return null;
   if(!empty($def->requiredmanufacturer)&&!in_array(strtolower($def->requiredmanufacturer),["manufacturer'none'",strtolower($leaf->manufacturer)],true))continue;
   $kind=in_array($ref,$v->titlepartlist??[],true)?'T':'P';
   $row=compact('word','priority','kind')+['rank'=>(float)$def->priority,'part'=>$a['part'],'ref'=>strtolower(explode("'",$ref)[1])];
   foreach($def->excludedbasetags??[] as $o)foreach($o as $k=>$x)if(isset($tags[strtolower($k)])){
    if($kind!=='P'||$row['rank']!==1.0)return null;
    $row['skip']=true;
   }
   if(isset($row['skip']))$row['rank']=0;
   if($kind==='T')$titles[]=$row;else $pool[]=$row;
  }
 }
 if($disabled||count($titles)!==1||count($pool)<2||count($pool)>5)return null;
 $out=[];
 while($pool&&count($out)<3){
  $j=0;
  foreach($pool as $k=>$e)if([$e['rank'],$e['priority']]>[$pool[$j]['rank'],$pool[$j]['priority']])$j=$k;
  if(empty($pool[$j]['skip']))$out[]=$pool[$j]['word'];
  $pool[$j]=$pool[count($pool)-1];array_pop($pool);
 }
 return implode(' ',[...$out,$titles[0]['word']]);
}
 private function grenade(array $r,string $manufacturer,?string &$estimate):?string{
  $stats=[];
  $tags=$ranked=$selection=$pool=[];
  foreach($r['parts'] as $d)foreach($d->addtags??[] as $set)foreach((array)$set as $tag=>$_)$tags[strtolower($tag)]=true;
  foreach($r['aspects'] as $a){
   if($a['unresolved'])continue;
   $v=$a['value'];
   foreach(array_merge($v->titlepartlist??[],$v->prefixpartlist??[]) as $ref){
    $row=$this->record($ref);
    if(empty($row->partname)||!is_numeric($row->priority??null))continue;
    if(!empty($row->requiredmanufacturer)&&strtolower($row->requiredmanufacturer)!==$manufacturer)continue;
    if((float)$row->priority===1.0&&in_array($ref,$v->prefixpartlist??[],true)&&!in_array($ref,$v->titlepartlist??[],true))$pool[]=[0,null];
    foreach($row->excludedbasetags??[] as $set)foreach((array)$set as $tag=>$_)if(isset($tags[strtolower($tag)]))continue 3;
    $priority=(float)$row->priority;
    if($priority>1&&in_array($ref,$v->prefixpartlist??[],true)&&!in_array($ref,$v->titlepartlist??[],true)){
     $word=self::text($row->partname);
     if($priority==2)$stats[]=$word;
     $pool[]=[$priority,$word];
    }
    if(in_array($ref,$v->titlepartlist??[],true)){
     $rank=array_search($v->selectionpriority??'Default',['Default','Low','Medium','High','Ultra','Legendary'],true);
     $selection[$ref]=max($selection[$ref]??0,(int)$rank);
    }
    $ranked[$ref]=[$priority,self::text($row->partname),in_array($ref,$v->titlepartlist??[],true)||$priority==3,$selection[$ref]??0];
   }
  }
  usort($ranked,fn($a,$b)=>$b[0]<=>$a[0]);
  $titles=$prefixes=[];
  foreach($ranked as $entry){if($entry[2])$titles[]=$entry;else $prefixes[]=$entry;}
  $preferred=$titles[0]??null;
  foreach($titles as $t)if($t[0]===$preferred[0]&&$t[3]>$preferred[3])$preferred=$t;
  $n=count($stats);
  if($n>=3&&!empty($titles[0][1])&&!in_array('', $stats,true))
  {
   $chosen=[];
   while(count($chosen)<3){
    $best=0;
    foreach($pool as $i=>$candidate)if($candidate[0]>$pool[$best][0])$best=$i;
    $chosen[]=$pool[$best][1];
    $pool[$best]=$pool[count($pool)-1];
    array_pop($pool);
   }
   $estimate=implode(' ',[...$chosen,$preferred[1]]);
  }
  if(!$titles||$titles[0][0]===($titles[1][0]??null))return null;
  $words=[];
  foreach(array_slice($prefixes,0,2) as $i=>$entry){
   if($entry[0]===($prefixes[$i+1][0]??null))return null;
   $words[]=$entry[1];
  }
  if($n>=3&&!empty($words[0])&&count(array_unique($stats))===1&&$stats[0]===$words[0])$words=array_fill(0,3,$words[0]);
  return implode(' ',[...$words,$titles[0][1]]);
 }
 private function projectedKit(array $r,string $title):?string{
  $payload=$aug=[];
  foreach($r['aspects'] as $a)foreach($a['value']->prefixpartlist??[] as $ref){
   $row=$this->record($ref);
   if(preg_match("/^inv_name_part'np_repkit_payload_/i",$ref)&&(float)($row->priority??0)===3.0)$payload[]=$row;
   elseif(preg_match("/^inv_name_part'np_repkit_aug_/i",$ref)&&(float)($row->priority??0)===2.0)$aug[]=$row;
   else return null;
  }
  if(!$payload)return null;
  $limit=2;
  if(($r['model']['composition']['unresolved']??null)==='Multiple encoded compositions'){
   $limit=3;
   foreach($r['roots'] as $root)$limit=$root->maxnumprefixes??$limit;
   if(!in_array((string)$limit,['1','2','3'],true))return null;
  }
  $words=array_slice($payload,0,(int)$limit);
  if(count($words)<$limit&&$aug)$words[]=end($aug);
  $words=array_map(fn($row)=>self::text($row->partname??null),$words);
  return count(array_filter($words))===count($words)?implode(' ',[...$words,$title]):null;
 }
 private function kit(array $r,string $title):?string{
  $payload=$aug=[];
  foreach($r['aspects'] as $a){
   $v=$a['value'];if(in_array($v->bdisableprefixes??null,[true,'true'],true))return null;
   foreach($v->prefixpartlist??[] as $ref){
    if(preg_match("/^inv_name_part'np_repkit_payload_/i",$ref))$payload[$ref]=$this->record($ref);
    elseif(preg_match("/^inv_name_part'np_repkit_aug_/i",$ref))$aug[$ref]=$this->record($ref);
    else return null;
   }
  }
  if(count($payload)!==1||count($aug)>2)return null;
  if(count($aug)===2&&(!isset(array_values($aug)[0]->priority)||reset($aug)->priority!==(end($aug)->priority??null)))return null;
  $words=[self::text(reset($payload)->partname??null)];
  if($aug)$words[]=self::text(end($aug)->partname??null);
  return count(array_filter($words))===count($words)?implode(' ',[...$words,$title]):null;
 }
 private function enhancementFallback(array $r):?string{
  require_once __DIR__.'/BrowserModel.php';
  $id=BrowserModel::identityFor($r);
  return !empty($id['manufacturer'])&&$id['typeLabel']?$id['manufacturer'].' '.$id['typeLabel']:null;
 }
 private function enhancementName(array $r,?string &$coreTitle):?string{
  if(!$this->enhancement){
   $rows=$this->db->query("SELECT typed FROM definitions WHERE namespace='inv_name_strategy' AND name='enhancementnamestrat' AND layer=0 LIMIT 2")->fetchAll(PDO::FETCH_COLUMN);
   if(count($rows)!==1)return null;
   $this->enhancement=json_decode($rows[0])->namingstrategy??null;
  }
  $s=$this->enhancement;
  if(!$s)return null;
  // Core occurrences count independently. Stat slots retain their last naming row.
  $cores=$slots=[];
  foreach($r['aspects'] as $a){
   $part=$a['part']??'';
   if(preg_match('/^stat(?:special)?_/i',$part))unset($slots[1]);
   $key=strtolower($a['value']->datatablerowname??'');
   if(str_starts_with($key,'part_core_'))$cores[]=$key;
   if(!str_starts_with($key,'part_stat_'))continue;
   if(!preg_match('/^part_stat([23]?)_/i',$part,$match))return null;
   $slots[(int)($match[1]?:1)]=$key;
  }
  // Only the contiguous prefix of occupied slots participates.
  $stats=[];
  for($i=1;isset($slots[$i]);$i++)$stats[]=$slots[$i];
  $n=count($cores);
  if($n===1||($n===2&&$cores[0]!==$cores[1])){
   foreach(($n===1?$s->singlecorenames:$s->combinationcorenames) as $row){
    $first=strtolower($row->firstattributename);
    if(!in_array($first,$cores,true))continue;
    if($n===2){
     $second=strtolower($row->secondattributename);
     if($first===$second||!in_array($second,$cores,true))continue;
    }
    $coreTitle=self::text($row->namepart->partname??null);
    break;
   }
   if(!$coreTitle)return null;
  }
  if(!$stats)return $coreTitle??$this->enhancementFallback($r);
  $suffix=$coreTitle?' '.$coreTitle:'';
  $single=static function($key)use($s){
   foreach($s->singlestatnames as $row)if(strtolower($row->firstattributename)===$key)return self::text($row->namepart->partname??null);
   return null;
  };
  if(count($stats)===1)return ($p=$single($stats[0]))?$p.$suffix:null;
  foreach($s->combinationstatnames as $row){
   $remaining=$stats;
   foreach([$row->firstattributename,$row->secondattributename] as $name){
    $i=array_search(strtolower($name),$remaining,true);
    if($i===false)continue 2;
    unset($remaining[$i]);
   }
   $pair=self::text($row->namepart->partname??null);
   if(!$pair)return null;
   if(!$remaining)return $pair.$suffix;
   $other=$single(reset($remaining));
   return $other?$pair.' '.$other.$suffix:null;
  }
  return null;
 }
 private function heavy(array $r,string $strategy,array $titles,?string &$heavyTitle,?string &$heavyEstimate):?string{
  if(count($titles)>1||!preg_match("/^inv_name_strategy'(heavyweaponnamestrat_[a-z]+)'$/",$strategy,$match))return null;
  $query=$this->db->prepare("SELECT typed FROM definitions WHERE namespace='inv_name_strategy' AND name=? AND layer=4 LIMIT 2");
  $query->execute([$match[1]]);$rows=$query->fetchAll(PDO::FETCH_COLUMN);
  if(count($rows)!==1)return null;
  $s=json_decode($rows[0])->namingstrategy;
  $parts=array_map(fn($p)=>strtolower($p['candidates'][0]['key']),$r['model']['parts']);
  $barrels=array_values(preg_grep('/^part_barrel_0[12]$/',$parts));
  $unique=array_filter($r['aspects'],fn($a)=>preg_match('/^part_(unique_)?barrel_/i',$a['part']??'')&&!empty($a['value']->titlepartlist));
  $title=!$barrels&&count($unique)===1?($titles[0]['text']??null):null;
  if(!$title&&($titles||count($barrels)!==1))return null;
  $read=fn($table,$row,$col)=>self::text($r['formula']->lookup((object)['datatable'=>$table,'rowname'=>$row,'columnname'=>$col])->value??null);
  $body=$mods=[];$validBody=true;
  foreach($parts as $p){
   if(str_starts_with($p,'part_body_')){
    if(!preg_match('/^part_body_([a-d])$/',$p,$m)){$validBody=false;continue;}
    $body[]=$m[1];
   }
   if(!$title&&preg_match('/^part_barrel_0[12]_/',$p)){
    if(!preg_match('/^part_barrel_0[12]_([a-d])(?:x[a-d])?$/',$p,$m))return null;
    if(!str_starts_with($p,$barrels[0].'_'))$foreign=true;
    $mods[]=$m[1];
   }
  }
  $distinct=count(array_unique($body))===count($body);
  $project=$validBody&&$distinct&&count($body)===4;
  if($validBody&&!$distinct&&$title)$heavyEstimate=$title;
  if(!$title&&$validBody&&count($mods)>2){
   sort($mods);$mods=array_values(array_unique([$mods[0],end($mods)]));
   if(!$distinct)$body=[];
   $project=true;
  }elseif(!empty($foreign))return null;
  $validBody=$validBody&&$distinct;
  if($project&&count($body)===4){sort($body);array_splice($body,2,1);}
  if(count($mods)>2||count(array_unique($mods))!==count($mods))return null;
  sort($body);sort($mods);
  $prefix='';
  if($body){
   $row='body_mod_'.$body[0].(count($body)===3?'.body_mod_'.$body[1]:'');
   $prefix=$read($s->bodyprefixmodnamedatatable,$row,count($body)>1?'mod'.end($body):'singleornomod');
  }
  if(!$title)$title=$read(str_ends_with($barrels[0],'1')?$s->barrelonemodnamedatatable:$s->barreltwomodnamedatatable,
    $mods?'barrel_mod_'.$mods[0]:'no_mod',isset($mods[1])?'mod'.$mods[1]:'singleornomod');
  $heavyTitle=$title;
  if($project&&$prefix!==null&&$title){$heavyEstimate=trim($prefix.' '.$title);return null;}
  return $validBody&&$prefix!==null&&$title?trim($prefix.' '.$title):null;
 }
 function resolve(array $r,bool $standardHeader=false):array{
  $heavyEstimate=$heavyTitle=null;$refs=$titles=[];$disabled=false;$strategy=$manufacturer='';$type='';
  foreach($r['roots'] as $root){
   if(!empty($root->namingstrategydef))$strategy=strtolower($root->namingstrategydef);
   if(!empty($root->manufacturer))$manufacturer=strtolower($root->manufacturer);
   if(in_array(strtolower($root->inv??''),['repair_kit','grenade_gadget','enhancement','heavy_weapon_gadget','classmod'],true))$type=strtolower($root->inv);
  }
  foreach($r['parts'] as $d)foreach($d->aspects??[] as $v){
   foreach($v->titlepartlist??[] as $ref)$refs[$ref]=true;
   $disabled=$disabled||in_array($v->bdisableprefixes??null,[true,'true'],true);
  }
  if(!$refs)foreach($r['aspects'] as $a)if(!$a['unresolved'])foreach($a['value']->titlepartlist??[] as $ref)
   if(preg_match("/^inv_name_part'np_repkit_manu_/i",$ref))$refs[$ref]=true;
  foreach(array_keys($refs) as $ref){
   $row=$this->record($ref);
   $titles[]=['ref'=>$ref,'text'=>self::text($row->partname??null),'priority'=>is_numeric($row->priority??null)?(float)$row->priority:null];
  }
  $m=$r['model'];$complete=!$m['inventory']['unresolved']&&!array_filter($m['parts'],fn($p)=>count($p['candidates'])!==1);
  $title=count($titles)===1?$titles[0]['text']:null;
  $grenadeEstimate=null;
  $name=$disabled?$title:null;
  if((!$disabled||$type==='enhancement')&&$complete){
   if($type==='grenade_gadget'){
    $name=$this->grenade($r,$manufacturer,$grenadeEstimate);
    if($standardHeader&&($new=$this->orderedGrenade($r))!==null){
     if(!$name&&$grenadeEstimate)$grenadeEstimate=$new;else $name=$new;
    }
   }
   elseif($type==='heavy_weapon_gadget'&&!$m['composition']['unresolved']&&!array_filter($r['aspects'],fn($a)=>$a['unresolved']))$name=$this->heavy($r,$strategy,$titles,$heavyTitle,$heavyEstimate);
   elseif($type==='enhancement'&&!$m['composition']['unresolved']&&!array_filter($r['aspects'],fn($a)=>$a['unresolved']))$name=$this->enhancementName($r,$heavyTitle);
   elseif($title&&!$m['composition']['unresolved']&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    if($strategy==="inv_name_strategy'shieldnamestrat'")$name=$this->shield($r,$title);
    elseif($type==='repair_kit')$name=$this->kit($r,$title);
   }
  }
  $skills=null;$classEstimate=null;
  if($type==='classmod'){
   require_once __DIR__.'/ClassSkills.php';
   $class=new ClassSkills($this->db);$skills=$class->collect($r);
   // Equal-priority class bodies select the first title in serialized order.
   $nameContext=$r;$projectBodies=false;
   $mixed=$m['composition']['unresolved']==='Multiple encoded compositions';
   $ranked=false;
   if(!$disabled&&$complete&&($mixed||!$m['composition']['unresolved'])&&count($titles)>=1&&count($titles)<=1024&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $rows=[];$refs=[];
    foreach($r['aspects'] as $i=>$a){
     $v=$a['value'];
     if(empty($v->titlepartlist)||empty($v->datatablerowname))continue;
     $rows[]=$i;$refs[]=count($v->titlepartlist)===1?$v->titlepartlist[0]:null;
    }
    $distinct=array_values(array_unique($refs));
    if(count($distinct)===1&&count($titles)>1&&in_array($distinct[0],array_column($titles,'ref'),true)&&
       !array_filter($titles,fn($t)=>!$t['text']||!is_numeric($t['priority']))){
     $top=max(array_column($titles,'priority'));
     $leaders=array_values(array_filter($titles,fn($t)=>$t['priority']===$top));
     if(count($leaders)===1){$ranked=true;$title=$leaders[0]['text'];}
    }
    $projectBodies=count($refs)>5||count($distinct)!==count($refs);
    if(count($refs)>1&&count($refs)<=1024&&$distinct===array_column($titles,'ref')&&!array_filter($titles,fn($t)=>!$t['text']||$t['priority']!==1.0||!str_starts_with(strtolower($t['ref']),"inv_name_part'np_cm_"))){
     $heavyTitle=$title=trim($titles[0]['text']);
     foreach(array_slice($rows,1) as $i)unset($nameContext['aspects'][$i]);
    }
   }
   if($title&&$complete&&(!$m['composition']['unresolved']||$mixed)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $fallback=false; $prefix=self::text($class->prefix($nameContext,$strategy,$skills,$mixed,$fallback));
    if($prefix&&!$mixed&&!$ranked&&!$fallback&&!$projectBodies)
     $prefix=self::text($class->prefix($nameContext,$strategy,$skills,false,$fallback,false,true))?:$prefix;
    if(!$prefix)$prefix=self::text($class->prefix($nameContext,$strategy,$skills,$mixed,$fallback,true,false,$outside));
    if(!$prefix&&!empty($outside)&&!$mixed&&!$disabled&&count($titles)===1&&$refs===array_column($titles,'ref')){
     $titleProjection=$title;$titleReason='Assumes no skill prefix because none of the selected skills match the body table.';
    }
    if($prefix){if($projectBodies||$ranked||$mixed||$fallback)$classEstimate=$prefix.' '.$title;else $name=$prefix.' '.$title;}
   }
  }
  // Priority can establish a partial title even when prefixes require
  // an unambiguous composition. Never promote this to a resolved name.
  if(($type==='heavy_weapon_gadget'||($m['composition']['unresolved']&&in_array('Weapon',array_column($m['inventory']['chain'],'key'),true)))&&$complete&&count($titles)>1&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
   require_once __DIR__.'/WeaponNames.php';
   $pick=WeaponNames::selectTitle($r,$titles);
   $heavyTitle=$pick['partialTitle']??null;
   if($heavyTitle&&$disabled&&in_array('Weapon',array_column($m['inventory']['chain'],'key'),true)){
    $flags=$pick['flags'][$pick['winner']][$pick['best'][1]]??[];
    if($flags&&!in_array(false,$flags,true))$name=$pick['title'];
   }
  }
  $weapon=null;
  if($complete&&!$m['composition']['unresolved']&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&str_starts_with($strategy,"inv_name_strategy'namestrat_")){
   require_once __DIR__.'/WeaponNames.php';
   $this->weapon??=new WeaponNames($this->db,$this->inventory->primaryMode());
   $weapon=$this->weapon->resolve($r,$titles,$strategy,$manufacturer);
   $name=$weapon['name']??$name;
  }
  $barrelProjection=false;
  if(!$name&&!$heavyEstimate&&$type==='heavy_weapon_gadget'&&$complete&&!$m['composition']['unresolved']&&
     !array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&!($disabled&&count($titles)===1)){
   $refs=[];
   foreach($r['aspects'] as $a)if(preg_match('/^part_(unique_)?barrel_/i',$a['part'])&&!empty($a['value']->titlepartlist))$refs=$a['value']->titlepartlist;
   if(count($refs)===1)foreach($titles as $t)if(!strcasecmp($refs[0],$t['ref'])&&$t['text']){
    $body=[];
    foreach($m['parts'] as $p)if($p['scope']==$r['type']&&preg_match('/^part_body_([a-d])$/i',$p['candidates'][0]['key'],$match))$body[]=strtolower($match[1]);
    $prefix='';
    if($body&&count(array_unique($body))===count($body)){
     sort($body);if(count($body)===4)array_splice($body,2,1);
     $prefix=null;
     if(preg_match("/^inv_name_strategy'(heavyweaponnamestrat_[a-z]+)'$/",$strategy,$match)){
      $q=$this->db->prepare("SELECT typed FROM definitions WHERE namespace='inv_name_strategy' AND name=? AND layer=4 LIMIT 2");
      $q->execute([$match[1]]);$defs=$q->fetchAll(PDO::FETCH_COLUMN);
      $table=count($defs)===1?json_decode($defs[0])->namingstrategy->bodyprefixmodnamedatatable??null:null;
      $row='body_mod_'.$body[0].(count($body)===3?'.body_mod_'.$body[1]:'');
      if($table)$prefix=self::text($r['formula']->lookup((object)['datatable'=>$table,'rowname'=>$row,'columnname'=>count($body)>1?'mod'.end($body):'singleornomod'])->value??null);
     }
    }
    if($prefix!==null){$heavyEstimate=trim($prefix.' '.$t['text']);$barrelProjection=true;}
   }
  }
  $localHeavy=false;
  if($name&&$type==='heavy_weapon_gadget'&&$complete&&!$m['composition']['unresolved']&&count($titles)===2&&
     $titles[0]['priority']!==null&&$titles[0]['priority']===$titles[1]['priority']&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
   $slots=$refsBySlot=[];
   foreach($m['parts'] as $i=>$p){
    $d=$r['parts'][$i]??null;$key=strtolower($p['candidates'][0]['key']);
    if($p['scope']==$r['type']&&isset($d->barrel))$slots[$key]['host']=true;
    if($p['scope']!=$r['type']&&isset($d->barrel_acc))$slots[$key]['import']=true;
   }
   foreach($r['aspects'] as $a)foreach($slots[strtolower($a['part']??'')]??[] as $slot=>$_)
    foreach($a['value']->titlepartlist??[] as $ref)$refsBySlot[$slot][strtolower($ref)]=true;
   if(count($refsBySlot['host']??[])===1&&count($refsBySlot['import']??[])===1){
    foreach($titles as $t)if($t['text']===$name&&isset($refsBySlot['import'][strtolower($t['ref'])]))
     foreach($titles as $u)if($u['text']&&$u['text']!==$name&&isset($refsBySlot['host'][strtolower($u['ref'])])){
      $heavyEstimate=$heavyTitle=$u['text'];$name=null;$localHeavy=true;
     }
   }
  }
  $gearEstimate=null;
  $mixedKit=$type==='repair_kit'&&count($titles)>1&&$m['composition']['unresolved']==='Multiple encoded compositions';
  if(!$name&&$complete&&(!$m['composition']['unresolved']||$mixedKit)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&
     ($type==='repair_kit'||($strategy==="inv_name_strategy'shieldnamestrat'"&&count($titles)>1))){
   require_once __DIR__.'/WeaponNames.php';
   $preferred=WeaponNames::selectTitle($r,$titles)['title']??null;
   if($preferred)$gearEstimate=$disabled?$preferred:($type==='repair_kit'?$this->projectedKit($r,$preferred):$this->shield($r,$preferred,true));
  }
  $titleProjection??=null;$titleReason??=null;
  if($complete&&$m['parts']&&!$name&&!$classEstimate&&!$grenadeEstimate&&!$gearEstimate&&empty($weapon['estimate'])){
   if(in_array('Weapon_AI_CustomBase',array_column($m['inventory']['chain'],'key'),true)&&$titles&&
      !array_filter($titles,fn($t)=>!$t['text']||$t['priority']===null)){
    $top=max(array_column($titles,'priority'));
    foreach($titles as $t)if($t['priority']===$top){$titleProjection=$t['text'];break;}
    $titleReason='Uses the first highest-priority title on an AI inventory root. Prefixes are uncertain.';
   }elseif(in_array('Weapon',array_column($m['inventory']['chain'],'key'),true)&&$type!=='heavy_weapon_gadget'&&$m['composition']['unresolved']==='No encoded composition'&&
           count($titles)>1&&!array_filter($titles,fn($t)=>!$t['text']||$t['priority']===null)&&max(array_column($titles,'priority'))===3.0){
    foreach($titles as $t)if($t['priority']===3.0){$titleProjection=$t['text'];break;}
    $titleReason='Only the first highest-priority title is shown. The missing composition leaves prefixes uncertain.';
   }elseif(array_intersect(array_column($m['inventory']['chain'],'key'),['Weapon_AR','Weapon_SG','Weapon_PS','Weapon_SM','Weapon_SR'])&&
      !$m['composition']['unresolved']&&count($titles)>1){
    $refs=[];
    foreach($r['aspects'] as $a)if(preg_match('/^part_(unique_)?barrel_/i',$a['part']))foreach($a['value']->titlepartlist??[] as $ref)$refs[]=$ref;
    $readable=array_filter($titles,fn($t)=>in_array($t['ref'],$refs,true)&&$t['text']&&$t['priority']!==null);
    if($readable){
     $best=max(array_column($readable,'priority'));
     if($best==3||(count($readable)===1&&!array_filter($titles,fn($t)=>$t['priority']===null||$t['priority']>$best))){
      foreach($readable as $t)if($t['priority']===$best){$titleProjection=$t['text'];break;}
      $titleReason='Partial name. Uses the highest-ranked readable barrel title. Imported titles, prefixes and suffixes remain uncertain.';
     }
    }
   }elseif($type==='grenade_gadget'&&count($titles)>1){
    $suppress=array_values(array_filter($r['aspects'],fn($a)=>in_array($a['value']->bdisableprefixes??false,[true,'true'],true)));
    $refs=count($suppress)===1?($suppress[0]['value']->titlepartlist??[]):[];
    if(count($refs)===1&&max(array_column($titles,'priority'))===3.0)
     foreach($titles as $t)if($t['ref']===$refs[0]&&$t['priority']===3.0)$titleProjection=$t['text'];
    $titleReason='Uses the highest-ranked imported title that disables prefixes. Mixed title order is uncertain.';
   }elseif($type==='classmod'&&!$titles&&!empty($skills['bonuses'])&&!array_filter($r['aspects'],fn($a)=>!empty($a['value']->titlepartlist))){
    $raw=$r['roots'][array_key_last($r['roots'])]->itembasename??null;
    if(is_string($raw)&&preg_match('/ Class Mod$/i',$raw))$titleProjection=self::text($raw);
    $titleReason='Uses the class-specific inventory name because no title source was found.';
   }
  }
  return compact('titleProjection','titleReason','localHeavy','barrelProjection','heavyEstimate','gearEstimate','classEstimate','grenadeEstimate','heavyTitle','weapon','skills','titles','name','strategy','disabled');
 }
}
