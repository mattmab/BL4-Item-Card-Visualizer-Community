<?php
declare(strict_types=1);
require_once __DIR__.'/GdSurface.php';
require_once __DIR__.'/CardNumbers.php';
final class GdCard extends GdSurface {
 // Compiled skilltrees_data graph membership. The omitted tree color is red.
 private const TREE_COLORS=[
  'progress_corpohacker_branch_assimilation_01'=>'red',
  'progress_corpohacker_branch_assimilation_02'=>'red',
  'progress_corpohacker_branch_assimilation_03'=>'red',
  'progress_corpohacker_branch_hackandslash_01'=>'blue',
  'progress_corpohacker_branch_hackandslash_02'=>'blue',
  'progress_corpohacker_branch_hackandslash_03'=>'blue',
  'progress_corpohacker_branch_virology_01'=>'green',
  'progress_corpohacker_branch_virology_02'=>'green',
  'progress_corpohacker_branch_virology_03'=>'green',
  'progress_corpohacker_trunk_assimilation'=>'red',
  'progress_corpohacker_trunk_hackandslash'=>'blue',
  'progress_corpohacker_trunk_virology'=>'green',
  'progress_ds_branch_death_01'=>'green',
  'progress_ds_branch_death_02'=>'green',
  'progress_ds_branch_death_03'=>'green',
  'progress_ds_branch_domination_01'=>'red',
  'progress_ds_branch_domination_02'=>'red',
  'progress_ds_branch_domination_03'=>'red',
  'progress_ds_branch_duplicate_01'=>'blue',
  'progress_ds_branch_duplicate_02'=>'blue',
  'progress_ds_branch_duplicate_03'=>'blue',
  'progress_ds_trunk_death'=>'green',
  'progress_ds_trunk_domination'=>'red',
  'progress_ds_trunk_duplicate'=>'blue',
  'progress_exo_branch_gimmick_01'=>'green',
  'progress_exo_branch_gimmick_02'=>'green',
  'progress_exo_branch_gimmick_03'=>'green',
  'progress_exo_branch_peopleperson_01'=>'blue',
  'progress_exo_branch_peopleperson_02'=>'blue',
  'progress_exo_branch_peopleperson_03'=>'blue',
  'progress_exo_branch_remoteagent_01'=>'red',
  'progress_exo_branch_remoteagent_02'=>'red',
  'progress_exo_branch_remoteagent_03'=>'red',
  'progress_exo_trunk_gimmick'=>'green',
  'progress_exo_trunk_peopleperson'=>'blue',
  'progress_exo_trunk_remoteagent'=>'red',
  'progress_grav_branch_exodusshard_01'=>'red',
  'progress_grav_branch_exodusshard_02'=>'red',
  'progress_grav_branch_exodusshard_03'=>'red',
  'progress_grav_branch_stasisshard_01'=>'blue',
  'progress_grav_branch_stasisshard_02'=>'blue',
  'progress_grav_branch_stasisshard_03'=>'blue',
  'progress_grav_branch_terminalshard_01'=>'green',
  'progress_grav_branch_terminalshard_02'=>'green',
  'progress_grav_branch_terminalshard_03'=>'green',
  'progress_grav_trunk_exodusshard'=>'red',
  'progress_grav_trunk_stasisshard'=>'blue',
  'progress_grav_trunk_terminalshard'=>'green',
  'progress_pld_branch_calamity_01'=>'red',
  'progress_pld_branch_calamity_02'=>'red',
  'progress_pld_branch_calamity_03'=>'red',
  'progress_pld_branch_cybernetics_01'=>'green',
  'progress_pld_branch_cybernetics_02'=>'green',
  'progress_pld_branch_cybernetics_03'=>'green',
  'progress_pld_branch_vengeance_01'=>'blue',
  'progress_pld_branch_vengeance_02'=>'blue',
  'progress_pld_branch_vengeance_03'=>'blue',
  'progress_pld_trunk_calamity'=>'red',
  'progress_pld_trunk_cybernetics'=>'green',
  'progress_pld_trunk_vengeance'=>'blue',
  'progress_robo_branch_cleromancy_1'=>'green',
  'progress_robo_branch_cleromancy_2'=>'green',
  'progress_robo_branch_cleromancy_3'=>'green',
  'progress_robo_branch_crossfire_1'=>'red',
  'progress_robo_branch_crossfire_2'=>'red',
  'progress_robo_branch_crossfire_3'=>'red',
  'progress_robo_branch_sleightofhand_1'=>'blue',
  'progress_robo_branch_sleightofhand_2'=>'blue',
  'progress_robo_branch_sleightofhand_3'=>'blue',
  'progress_robo_trunk_cleromancy'=>'green',
  'progress_robo_trunk_crossfire'=>'red',
  'progress_robo_trunk_sleightofhand'=>'blue',
 ];
 private function skillBadge(string $file,string $key,float $x,float $y,int $side=78):int{
  $tree=self::TREE_COLORS[strtolower(explode(',',$key)[0])]??null;
  // Loveless exports are glyphs. Tree membership wins even when the
  // filename names a different color. Keep pre-framed DLC art unchanged.
  if(str_starts_with($file,'corpo_hacker_icons/passives/')&&str_starts_with(strtolower($key),'progress_corpohacker_')&&$tree){
   [$back,$ink]=match($tree){
    'red'=>[0xaa3927,0xdb834e],
    'blue'=>[0x2e6ea4,0x3cafae],
    'green'=>[0x2e765f,0x7dcd75]
   };
   if($this->sprite(self::ART.'item_card_passive_icon_container.png',$x,$y,$side,$side,true,$back)){
    $this->sprite($file,$x+$side*.15,$y+$side*.15,$side*.70,$side*.70,true,$ink);
    return $ink;
   }
  }
  $raw=str_starts_with($file,'_shared/assets/ico_ui_art_passives/');
  if(!$raw&&preg_match('/_(green|blue|red)_/',$file,$match))$tree=$match[1];
  [$fg,$edge,$top,$bottom]=match($tree){
   'green'=>[0x87d879,0x367460,0x051711,0x0b2e23],
   'blue'=>[0x43c3c8,0x346c98,0x02121e,0x05253d],
   'red'=>[0xe0a55f,0x9d3d2e,0x1f0400,0x3e0900],
   default=>[0xe8edf1,null,null,null]
  };
  if(!$raw||!$edge){$this->sprite($file,$x,$y,$side,$side);return $fg;}
  $size=$this->xy($side);
  for($i=0;$i<$size;$i++){
   $dist=min($i,$size-1-$i);
   $cut=max(0,$this->xy(round($side*.205))-$dist);
   $left=$this->xy($x)+$cut;$right=$this->xy($x)+$size-1-$cut;$line=$this->xy($y)+$i;
   imageline($this->im,$left,$line,$right,$line,$edge);
   if($dist<$this->s)continue;
   $fill=0;
   foreach([0,8,16] as $shift){
    $start=($top>>$shift)&255;
    $fill|=(int)round($start+((($bottom>>$shift)&255)-$start)*$i/($size-1))<<$shift;
   }
   $pad=$cut?$this->xy(1.4):$this->s;
   imageline($this->im,$left+$pad,$line,$right-$pad,$line,$fill);
  }
  $this->sprite($file,$x+$side*.154,$y+$side*.154,$side*.692,$side*.692,true,$fg);
  return $fg;
 }
 private array $icons,$tints,$palette;
 private function wrap(string $text,int $width,int $size,int $color,string $font='medium',bool $muted=false):array{
  $lines=[[]];$offset=0;$gap=0;$colors=[$color];
  preg_match_all('~\[/?[a-z_0-9]+\]|[^\s\[]+|\s+|\[~i',$text,$matches);
  $space=self::advance(' ',$size,$font);
  $tokens=$matches[0];$through=-1;
  foreach($tokens as $i=>$token){
   if(trim($token)===''){$gap=$space;continue;}
   $icon=null;$tint=null;
   if(preg_match('~^\[(/?)([a-z_0-9]+)\]$~i',$token,$tag)){
    $name=strtolower($tag[2]);
    if($name==='nowrap'&&!$tag[1]&&$i>$through){
     $need=0;
     for($j=$i+1;isset($tokens[$j]);$j++){
      $word=$tokens[$j];
      if(strtolower($word)==='[/nowrap]'){
       if($need<=$width){
        $through=$j;
        if($offset&&$offset+$gap+$need>$width){$lines[]=[];$offset=$gap=0;}
       }
       break;
      }
      if($word[0]==='[')$need+=isset($this->icons[strtolower(trim($word,'[]'))])?23:0;
      else $need+=trim($word)===''?$space:self::advance($word,$size,$font);
     }
    }
    if($tag[1]){if(count($colors)>1)array_pop($colors);continue;}
    if($name==='newline'){$lines[]=[];$offset=$gap=0;continue;}
    if(!isset($this->icons[$name])){$colors[]=isset($this->palette[$name])?hexdec(ltrim($this->palette[$name],'#')):end($colors);continue;}
    $icon=$this->icons[$name];
    if(isset($this->tints[$name]))$tint=self::rgb($this->tints[$name]);
   }
   $w=$icon?23:(str_starts_with($token,'≈')?self::width(substr($token,3),$size,$font)+.65*$size:self::advance($token,$size,$font));
   $next=$i+1;
   while(str_starts_with($tokens[$next]??'','[/'))$next++;
   preg_match('/^[,.;:!?]+/',$tokens[$next]??'',$punct);
   $tail=self::advance($punct[0]??'',$size,$font);
   if($i>$through&&$offset&&$offset+$gap+$w+$tail>$width&&!preg_match('/^[.,;:!?]/',$token)){$lines[]=[];$offset=0;}
   // Keep punctuation following a closing style tag inside the final fragment.
   if(!$icon && $w+$tail>$width && preg_match_all('/\X/u',$token,$clusters)>1){
    $token='';
    foreach($clusters[0] as $index=>$cluster){
     $test=$token.$cluster;
     $reserve=$index===count($clusters[0])-1?$tail:0;
     if($token!=='' && self::advance($test,$size,$font)+$reserve>$width){
      $lines[count($lines)-1][]= [0,$token,$muted?0xaab7bc:end($colors),null,null,self::advance($token,$size,$font)];
      $lines[]=[];$offset=$gap=0;$token='';
     }
     $token.=$cluster;
    }
    $w=self::advance($token,$size,$font);
   }
   if($offset)$offset+=$gap;
   $lines[count($lines)-1][]=[$offset,$token,$muted?0xaab7bc:end($colors),$icon,$tint,min($w,$width)];
   $offset+=$w;$gap=0;
  }
  return $lines;
 }
 private static function rgb(array $c):int{return ($c[0]<<16)|($c[1]<<8)|$c[2];}
 private function line(array $line,$x,$y,$size,$font='medium',$center=false,$muted=false):void{
  if($center&&$line){$last=end($line);$x-=($last[0]+$last[5])/2;}
  foreach($line as [$offset,$token,$color,$icon,$tint,$w]){
   if($icon)$this->sprite($icon,$x+$offset,$y-20,23,23,true,$tint,1,$muted);
   elseif(str_starts_with($token,'≈'))$this->rating($token,$x+$offset,$y,$size,$color,$font,'left',max(1,$w));
   else $this->text($token,$x+$offset,$y,$size,$color,$font,'left',max(1,$w));
  }
 }
 private static function nativeEffectText(string $text,string $ref,?string $timed):string{
  $text=str_replace('UnknownxUnknown','Unknown × Unknown',$text);
  if(preg_match("~^ui_stat'uistat_(?:ub_tor_sg_01|rocketreload_desc|firewall_desc)'$~i",$ref))
   $text=preg_replace_callback('~\b(\d{1,3}(?:,\d{3})+)(?= Damage\b)~',function($m){
    $amount=(float)str_replace(',','',$m[1]);
    return $amount>=100000&&$amount<10000000?number_format(round($amount/1000)).'k':$m[0];
   },$text);
  if($timed&&preg_match("~^ui_stat'uistat_repkit_aug_(?:uni_shinywarpaint|u_alldmg|o_firerate)'$~i",$ref))
   $text=str_replace('?s','≈'.$timed.'s',$text);
  return $text;
 }
 private function effects(array $item,string $type,string $mode='extended'):array{
  $mixed=[];$weapon=str_starts_with($type,'weapon_')||$type==='heavy_weapon_gadget';
  $typeLines=[];
  $normal=$hidden=$skills=[];$class=$type==='classmod';$typeIcon=null;$typeLabel=$item['identity']['typeLabel']??'';
  foreach($item['stats'] as $s){
   $group=strtolower($s['group']??'');
   if($group==="ui_stat_group'typeline'"&&$s['visibility']==='visible'){
    if($class&&$s['display'])$typeLabel=$s['display'];
    if(in_array($type,['armor_shield','energy_shield','enhancement'],true)){
     if(!$typeLines&&!empty($s['display'])&&preg_match("/^ui_stat'uistat_grenade_typeline_/i",$s['ref']??''))$typeLabel=$s['display'];
     $typeLines[]=$s['display'];
    }
    if(str_starts_with($type,'weapon_')){
     $typeLines[]=$s['display'];
     if(count($typeLines)===2&&$typeLines[0])$typeLabel=$typeLines[0];
    }
    if($class||str_starts_with($s['icon']??'','_shared/assets/ico_ui_art_item_card_type/'))$typeIcon=$s['icon'];
   }
   // Off-category UI groups retain their own descriptions, not their host's stat slots.
   if(($weapon||in_array($type,['energy_shield','armor_shield'],true)) && $s['visibility']==='visible' && !empty($s['sourceParts'])){
    $ref=strtolower($s['ref']??'');
    $cm=$group==="ui_stat_group'text'" && str_starts_with($ref,"ui_stat'uistat_cm_");
    $core=$group==="ui_stat_group'primary'" && str_starts_with($ref,"ui_stat'uistat_enh_core_");
    $description=$s['display']?:$s['cookedText'];
    if((($cm&&$weapon)||$core)&&$description){
     $mixed[]=[$description,$s['icon'],false,'',[1,$s['priority'],1,$s['slotOrder']],$s['ref'],$s];
     continue;
    }
   }
   if($group!=="ui_stat_group'secondary'"&&!($class&&$group==="ui_stat_group'text'")&&!($type==='enhancement'&&$group==="ui_stat_group'primary'"))continue;
   $text=$s['display']?:$s['cookedText'];
   if($s['visibility']==='hidden'){
    if($s['rule']==='explicit-exclusion'&&$text&&$group==="ui_stat_group'secondary'"&&array_filter($s['decision']['sources'],fn($src)=>$src['applied']))$hidden[]=['HIDDEN   '.$text,$s['icon'],true,$s['note']];
    continue;
   }
   if(!$text&&!$s['template'])continue;
   $note=$s['visibility']==='unresolved'?'Visibility unresolved.':'';
   if(!$text){$text=preg_replace('/\{[^}]+\}|\$VALUE\$/','Unknown',preg_replace('/(?:\{[^{}]+\}|\$VALUE\$)(s\b|%|cm\b)/','?$1',$s['partialText']??$s['template']));$note=trim($note.' Effect contains unresolved values.');}
   $rank=[$class&&$group==="ui_stat_group'text'"?0:1,$s['priority'],str_starts_with(strtolower($s['ref']),"ui_stat'uistat_pearl_")?0:1,$s['slotOrder']];
   $normal[]=[$text,$s['icon'],false,$note,$rank,$s['ref'],$s];
  }
  if($class){
   $pos=[];foreach($normal as $idx=>$n)if(str_starts_with(strtolower($n[5]),"ui_stat'uistat_classmod_stat_"))$pos[]=$idx;
   if(count($pos)<=8)for($j=count($pos)-1;$j>0;$j--){
    $k=0;for($i=1;$i<=$j;$i++)if($normal[$pos[$i]][4][1]>$normal[$pos[$k]][4][1])$k=$i;
    [$normal[$pos[$j]],$normal[$pos[$k]]]=[$normal[$pos[$k]],$normal[$pos[$j]]];
   }
  }
  require_once __DIR__.'/EffectOrder.php';
  EffectOrder::sort($normal,$item['stats'],$type,$item['parts']??[]);
  foreach($item['classModPassives']['bonuses']??[] as $bonus){
   if(!empty($bonus['emptyCoordinate'])||($mode==='native'&&empty($bonus['presentation']['icon']))){
    // Native keeps the grant even for an empty tree coordinate.
    if($mode==='native'){
     $cap=$bonus['maxRank']??null;
     $skills[]=[$bonus['points'],null,$bonus['key'],sprintf('%+d',$bonus['points']).(is_int($cap)&&$cap>0?'/'.$cap:'')];
    }
    continue;
   }
   $icon=null;
   if(preg_match('~/uiresources/((?:_shared/assets|skill_icons/passives|corpo_hacker_icons/passives)/[\w/-]+)\.~i',$bonus['presentation']['icon']??'',$m))$icon=strtolower($m[1]).'.png';
   $cap=$bonus['maxRank']??null;
   $rank=sprintf('%+d',$bonus['points']).(is_int($cap)&&$cap>0?'/'.$cap:'');
   if($icon&&$this->asset($icon))$skills[]=[$bonus['points'],$icon,$bonus['key']??'',$rank];
   else $normal[]=[$rank.' '.($bonus['presentation']['name']??'Unresolved skill'),null,false,''];
  }
  if($mode!=='native')usort($skills,fn($a,$b)=>$b[0]<=>$a[0]);
  // Only the Secondary widget has a verified four-entry budget.
  // Imported visible cores retain their own Primary group. Hidden rows remain inspector-only.
  if($mode==='native'){
   $secondary=0;$selected=[];$timed=null;
   // Imported core descriptions belong to Primary and consume no Secondary slots.
   if($mixed){
    $cores=array_values(array_filter($mixed,fn($row)=>str_starts_with(strtolower($row[5]),"ui_stat'uistat_enh_core_")));
    if(str_starts_with($type,'weapon_')&&count($cores)<=4)$cores=array_reverse($cores);
    // Observed tied Primary permutations, restricted to replicated counts.
    if((str_starts_with($type,'weapon_')||in_array($type,['energy_shield','armor_shield'],true))&&count(array_unique(array_column($cores,5)))===count($cores)){
     $n=count($cores);$order=null;
     if(str_starts_with($type,'weapon_')){
      $order=match($n){
       6=>[3,5,4,2,1,0],7=>[4,6,5,3,2,0,1],8=>[0,1,7,6,3,5,2,4],
       9=>[0,1,2,8,7,6,5,4,3],10=>[1,2,9,8,6,0,7,5,3,4],
       11=>[1,2,3,0,10,9,8,5,7,6,4],12=>[2,3,11,10,8,0,1,9,7,4,5,6],default=>null};
      if($n!==14&&$n>=13&&$n<=44&&(!($n%2)||$n<=19)){
       $m=intdiv($n,2)-4;
       $order=$n%2?[$m,$m+1,$m+2,$m-1,$n-1,$n-2,$n-3,...range(0,$m-2),$n-6,$n-4,$n-5,...range($m+3,$n-7)]
        :[$m,$m+1,$n-1,$n-2,$n-3,$n-4,...range(0,$m-1),$n-6,$n-5,...range($m+2,$n-7)];
      }
     }elseif($n===11||$n===43){
      $m=intdiv($n-5,2);
      $order=[$m+1,$m,...range(0,$m-1),$n-2,$n-1,...range($m+2,$n-3)];
     }
     $seen=[];$last='';$ended=false;
     if($order)foreach($item['parts']??[] as $part){
      $key=count($part['candidates']??[])===1?strtolower($part['candidates'][0]['key']):'';
      if(str_ends_with($type,'_shield')&&str_starts_with($key,'part_unique_'))continue;
      if(!preg_match('/^part_core_([^_]+)_/',$key,$hit)){
       if($last){$ended=true;if(str_contains($key,'licensed')){$order=null;break;}}
       continue;
      }
      if($ended||($last!==$hit[1]&&isset($seen[$hit[1]]))){$order=null;break;}
      $last=$hit[1];$seen[$last]=true;
     }
     if($order&&$last)$cores=array_map(fn($i)=>$cores[$i],$order);
    }
    foreach($cores as $core)$selected[]=$core;
   }
   foreach($item['properties']??[] as $f)if($f['label']==='Heal Over Time'&&($f['resolution']??null)==='estimated'&&
    preg_match('/ over (\d+)s$/',$f['display'],$match))$timed=$match[1];
   // The native Text widget is shared across categories. Restrict the tie rule
   // to visible resolved class text at a common priority.
   $texts=array_values(array_filter($item['stats']??[],fn($s)=>strtolower($s['group']??'')==="ui_stat_group'text'"&&$s['visibility']==='visible'));
   $n=count($texts);$pick=null;
   if($n && $n<=128 && count(array_unique(array_column($texts,'ref')))===$n &&
     !array_filter($texts,fn($s)=>($s['priority']??null)!=-1000||($s['textState']??null)!=='resolved'||!str_starts_with(strtolower($s['ref']),"ui_stat'uistat_cm_"))){
    // First slot after small selection sort or large middle-pivot partition.
    $pick=$texts[$n===1?0:($n<=8?1:intdiv($n,2))];
   }
   $limited=str_starts_with($type,'weapon_')||in_array($type,[
    'classmod','enhancement','energy_shield','armor_shield',
    'heavy_weapon_gadget','grenade_gadget','repair_kit'],true);
   foreach($normal as $row){
    $stat=$row[6]??null;
    if(!$stat){$selected[]=$row;continue;} // text fallback for a skill
    if($stat['visibility']!=='visible')continue;
    $group=strtolower($stat['group']);
    if($class&&$group==="ui_stat_group'text'"){
     $legend=$item['presentation']['classLegendary']??null;
     if((($legend['status']??null)==='resolved'?$legend['headline']:($pick['ref']??null))!==$stat['ref'])continue;
    }
    if($limited&&$group==="ui_stat_group'secondary'"&&++$secondary>4)continue;
    $nativeText=self::nativeEffectText($row[0],$stat['ref'],$timed);
    if($nativeText!==$row[0]&&str_contains($nativeText,'≈'))$row[3]='Estimated duration from mixed Repkit modifiers.';
    $row[0]=$nativeText;
    $selected[]=$row;
   }
   if(!$class&&$pick)$selected[]=[$pick['display']?:$pick['cookedText'],$pick['icon'],false,'',[],$pick['ref'],$pick];
   return [$selected,$skills,$typeIcon,$typeLabel];
  }
  if($mixed)$mixed[0][3]='Mixed item. These extra descriptions do not confirm that the effects activate.';
  // Count exact scoped blocks, never inherited definitions or modifier operations.
  $counts=[];$ids=[];$ambiguous=[];
  foreach($item['parts']??[] as $p){
   if(count($p['candidates']??[])!==1){
    foreach($p['candidates']??[] as $c)$ambiguous[strtolower($c['key'])]=true;
    continue;
   }
   $k=strtolower($p['candidates'][0]['key']);
   $id=$p['scope'].':'.substr(strrchr(':'.$p['block'],':'),1);
   if(isset($ids[$k])&&$ids[$k]!==$id)$ambiguous[$k]=true;
   $ids[$k]=$id;$counts[$k]=($counts[$k]??0)+1;
  }
  $explained=false;
  foreach($normal as &$row){
   $copies=[];
   foreach(array_unique(array_map('strtolower',$row[6]['sourceParts']??[])) as $k)
    if(!isset($ambiguous[$k])&&($counts[$k]??0)>1)$copies[]='×'.$counts[$k];
   if(!$copies)continue;
   $row[0].='  '.(count($copies)>1&&count(array_unique($copies))===1
     ? $copies[0].' each ('.count($copies).' parts)' : implode(' / ',$copies));
   if(!$explained)$row[3]=trim($row[3].' × counts stacked copies per part. Bonuses may not stack.');
   $explained=true;
  }
  unset($row);
  return [array_merge($normal,$mixed,$hidden),$skills,$typeIcon,$typeLabel];
 }
 // Industry lacks U+2248. Draw both waves explicitly at output scale.
 private function rating(string $text,$x,$y,$size,$ink,$style='medium',$align='left',$limit=820):void{
  // FreeType hinting changes the width after scaling, especially at 1x.
  if(strlen($text)>14&&str_contains($text,'M')){
   $mark=str_starts_with($text,'≈');
   $digits=$mark?substr($text,3):$text;
   do{
    $box=imagettfbbox($size*.75*$this->s,0,self::font($style),$digits);
    $actual=($box[2]-$box[0])/$this->s+($mark?$size*.65:0);
    if($actual<=$limit-3)break;
    $size*=min(.97,($limit-4)/$actual);
   }while($size>2);
   if($align==='center'){$x-=$actual/2;$align='left';}
  }
  if(!str_starts_with($text,'≈')){$this->text($text,$x,$y,$size,$ink,$style,$align,$limit);return;}
  $body=substr($text,3);
  $width=self::width($body,$size,$style)+$size*.65;
  if($width>$limit){$size*=$limit/$width;$width=$limit;}
  if($align==='center')$x-=$width/2;
  $w=$this->xy(.52*$size);
  for($j=0;$j<2;$j++)for($i=0;$i<$w;$i++){
   $a=$this->xy($x)+$i;
   $b=$this->xy($y-$size*(.47-.16*$j+.046*sin(2*M_PI*$i/$w)));
   imageline($this->im,$a,$b,$a,$b+max(1,$this->xy($size*.07)-1),$ink);
  }
  $this->text($body,$x+.65*$size,$y,$size,$ink,$style);
 }
 private function tiles(array $fields,int $y,bool $wide,bool $pearl,bool $native):void{
  if(!$fields)return;
  $size=($pearl?26:23)+($native?3:0);$ink=$pearl?0xe3dbd4:0xffffff;
  $step=794/count($fields);$w=$step-(count($fields)>1?5:0);$h=$wide?62:95;
  foreach(array_values($fields) as $i=>$f){
   $x=28+$step*$i;$mid=$x+$w/2;$text=$f['display'];
   $this->box($x,$y,$w,$h,0x10232f);
   $this->slice(self::ART.'item_card_primary_stat_background.png',$x,$y,$w,$h,round($h*.128),floor($h/2));
   $edge=$this->xy(round($h*.128));$bottom=$this->xy($y+$h)-1;
   foreach([[$this->xy($x),1],[$this->xy($x+$w)-1,-1]] as [$xx,$sign])
    imagefilledpolygon($this->im,[$xx,$bottom,$xx,$bottom-$edge,$xx+$sign*$edge,$bottom],0x0e1b24);
   if($i)$this->sprite(self::ART.'stat_divider.png',$x-6,$y+($wide?15:48),7,31,true);
   $icon='_shared/assets/ico_ui_art_item_stats/ico_ui_art_'.$this->spec['icons'][$f['label']].'.png';
   if($wide){
    if($native){
     $preferred=$pearl?29:26;
     $size=min($preferred,max(1,(int)floor(($w-62)*$preferred/max(1,self::advance($text,$preferred)))));
    }
    $left=$mid-(54+self::advance($text,$size))/2;
    $this->sprite($icon,$left,$y+8,46,46,true);$this->text($text,$left+54,$y+40,$size,$ink);
   }else{
    $this->sprite($icon,$mid-25,$y+8,50,50,true);
    if($f['label']==='Recharge delay')$text=rtrim($text,'s');
    if($f['label']==='Radius')$text=str_replace(' cm','cm',$text);
    if($native&&$f['label']==='Grenade damage'&&preg_match('/^(≈?)([0-9,]+)$/u',$text,$match)){
     $amount=(float)str_replace(',','',$match[2]);
     if($amount>=100000&&$amount<10000000)$text=$match[1].number_format(round($amount/1000)).'k';
    }
    if($f['label']==='Charges'&&preg_match("/^≈?[0-9]+$/u",$text))$text.=preg_match('/^≈?1$/u',$text)?' Charge':' Charges';
    $this->rating($text,$mid,$y+83,$size,$ink,'medium','center',$w-8);
   }
  }
 }
 private function banners(array $fields):array{
  $out=[];
  foreach($fields as $label=>$f){
   if($label==='Elemental resistance')$out[]=[strtolower($f['element']),$f['display']];
   elseif(preg_match('/^(Fire|Shock|Radiation|Corrosive) damage$/',$label,$m))$out[]=[strtolower($m[1]),$f['display'].' | '.($fields['Elemental chance']['display']??'Unresolved').' Chance'];
   elseif($label==='Cryo efficiency')$out[]=['cryo',$f['display']];
   elseif($label==='Secondary Cryo efficiency')$out[]=['cryo','Alt fire · '.$f['display']];
   elseif($label==='Secondary elemental chance')$out[]=[$f['element'],'Alt fire · '.($fields['Secondary elemental damage']['display']??'Unresolved').' | '.$f['display'].' Chance'];
  }
  return $out;
 }

 private function pearlHeader(int $height,string $file):void{
  // Project each logical row onto the same gradient axis used by Canvas.
  $dy=$height-18;$den=632*632+$dy*$dy;
  for($y=0;$y<$dy;$y++){
   $from=0;$previous=null;
   for($x=0;$x<=814;$x++){
    $t=min(1,($x*632+$y*$dy)/$den);
    [$a,$b,$u]=$t<.45?[[18,96,98],[14,61,67],$t/.45]:[[14,61,67],[14,46,54],($t-.45)/.55];
    $rgb=0;
    for($k=0;$k<3;$k++)$rgb=($rgb<<8)|(int)round($a[$k]+$u*($b[$k]-$a[$k]));
    if($rgb!==$previous||$x===814){
     if($x>$from)$this->box(18+$from,18+$y,$x-$from,1,$previous);
     $previous=$rgb;$from=$x;
    }
   }
  }
  $texture=$this->asset($file);if(!$texture)return;
  $ratio=imagesx($texture)/imagesy($texture);
  $w=min(46.15,6.1*$ratio)*850/54.6;$h=$w/$ratio;
  $x=(850-$w)/2;$y=$height-12-$h;
  for($j=0;$j<$h;$j++)$this->box(18,$y+$j,814,1,((127-(int)round(9*$j/$h))<<24)|0xd453bc);
  $this->sprite($file,$x,$y,$w,$h);
  $this->sprite($file,$x,$y,$w,$h,false,null,.75);
 }
 private function header(array $id,array $lines,int $height,?array $headline,$level,$icon,$typeLabel,$note):void{
  $rarity=$id['rarity']??'';$pearl=$rarity==='Pearlescent';
  $color=hexdec(ltrim($this->spec['colors'][$rarity]??'dae8ee','#'));
  $this->box(18,18,814,$height-18,$pearl?0x0e3940:0x192c36);
  $prefix='dlc/common/uiresources/dlc_rarity_pips/assets/';
  if($pearl){
   $this->pearlHeader($height,$prefix.'ui_art_pearl_texture_itemcard.png');
   $pip=$prefix.'rarity_pip_06_pearl.png';
  }else{
   $n=array_search($rarity,['Common','Uncommon','Rare','Epic','Legendary'],true);
   $pip=$n===false?null:'components/rarity_pips/assets/ui_art_asset/rarity_pip_0'.($n+1).'_'.strtolower($rarity).'.png';
   if(isset($this->spec['tints'][$rarity]))$this->slice(self::ART.'item_card_header_background_2.png',18,21,814,$height-27,399,39,self::rgb($this->spec['tints'][$rarity]),.30,null,.70);
  }
  if($pearl){
   for($pass=0;$pass<3;$pass++)$this->slice(self::ART.'item_card_header_fui.png',8,18,834,$height-18,49,65,0xffffff);
  }else $this->slice(self::ART.'item_card_header_fui.png',18,18,814,$height-18,44,48,$color);
  $man=strtolower($id['manufacturer']??'');
  if($man)$this->sprite('_shared/assets/ui_art_manufacturer_logos/ui_art_manu_itemcard_logomark_'.$man.'.png',670,56,145,$height-68,false,null,$pearl?.52:.25);
  $type=$id['type']??'';
  $key=$this->spec['classes'][$type]??($type==='grenade_gadget'?'grenade_'.($man==='ripper'?'borg':$man):null);
  $art='_shared/assets/ico_ui_art_item_card_type/ico_art_item_card_';
  $icon??=$key?$art.$key.'.png':null;
  if($type==='classmod'){
   $this->sprite($icon,615,24,91,91);
   $this->sprite($art.'class_mod.png',684,79,50,40);
  }elseif($pearl&&($headline['label']??null)==='DPS')$this->sprite($icon,509,$height-122.5,272,77,true);
  else $this->sprite($icon,557,56.5,220,69,true);
  foreach($lines as $i=>$line)$this->line($line,32,($pearl?60:56)+40*$i,$pearl?35:30,'demi');
  if($note)$this->text($note,32,48+count($lines)*40,18,0xaab7bc);
  $this->text('Lvl '.($level??'?'),818,$pearl?60:56,$pearl?35:30,$pearl?0xe3dbd4:0xffffff,'demi','right');
  $ty=$height-($headline?($pearl?108:86):45);
  $has=$this->sprite($pip,32,$ty+5,67,14,false,$color);
  $this->text($typeLabel,$has?106:32,$ty+($pearl?22:19),$pearl?26:23,$color);
  if($headline){
   $value=$headline['display'];$unit=$headline['label'];$label=$value.' '.$unit;
   $split=$pearl&&$unit==='DPS';$size=$pearl?26:23;
   $valueWidth=str_starts_with($value,'≈')?self::width(substr($value,3),38,'demi')+25:self::advance($value,38,'demi');
   $headlineSize=38;
   if($split&&$valueWidth>375){$headlineSize*=375/$valueWidth;$valueWidth=375;}
   $width=min(504,ceil($split?$valueWidth+self::advance($unit,$size)+50:self::advance($label,$size)+28));
   $top=$height-($split?69:49);
   $this->slice(self::ART.'item_card_dps_backing.png',28,$top,$width,$split?55:43,22,21);
   if($split){
    $this->rating($value,50,$top+39,$headlineSize,0xe3dbd4,'demi','left',375);
    $this->text($unit,58+$valueWidth,$top+40,$size,0xa1b2b5);
   }else $this->rating($label,40,$height-21,$size,0xffffff,'medium','left',476);
  }
 }
 public const WATERMARKS=['mattmab'=>'MATTMAB','amw'=>'MATTMAB X AMW','tacklebox'=>'MATTMAB X TACKLEBOX','gzo'=>'MATTMAB X GZO','funk'=>'MATTMAB X FUNK'];
 public function render(array $item,int $scale,string $watermark='mattmab',string $mode='extended',?int $webpWidth=null):string{
  $brand=self::WATERMARKS[$watermark]??throw new InvalidArgumentException('Invalid watermark');

  $this->spec=json_decode(file_get_contents(__DIR__.'/layout.json'),true,512,JSON_THROW_ON_ERROR);
  $this->icons=$item['markupIcons']+['symb_icon'=>'corpo_hacker_icons/markup_icons/ico_corpo_symbiosis.png'];
  $this->tints=$item['markupTints'];$this->palette=$this->spec['palette'];
  $id=$item['identity'];$type=$id['type']??'';$pearl=$id['rarity']==='Pearlescent';
  [$effects,$skills,$icon,$typeLabel]=$this->effects($item,$type,$mode);
  $this->palette+=['primary'=>'#ff8500'];
  if($typeLabel==='Rogue Class Mod')$this->palette+=['rd_color'=>'#30c7a3'];
  $native=$mode==='native';
  $f=array_column($item['properties'],null,'label');
  if(($f['Rarity']['resolution']??null)==='estimated'){
   $id['rarity']=$f['Rarity']['estimate'];
   $pearl=$id['rarity']==='Pearlescent';
   $typeLabel=$f['Rarity']['display'].' · '.$typeLabel;
  }
  $estimatedName=($f['Name']['resolution']??null)==='estimated';
  if(array_filter($f,fn($field)=>($field['resolution']??null)==='estimated'))
   array_unshift($effects,[$type==='classmod'?'Estimated text uses the available item parts. See inspector for assumptions.':'Estimates use the available parts and firing data. See inspector for assumptions.',null,false,'']);
  if($native&&($f['Capacity']['display']??'')==='-'&&in_array($f['Armor segments']['estimate']??null,[0,0.0],true))$f['Armor segments']['display']='≈-';
  if(isset($f['Damage']['display']))$f['Damage']['display']=CardNumbers::compact($f['Damage']['display']);
  if($type==='heavy_weapon_gadget'&&isset($f['DPS']['display']))$f['DPS']['display']=CardNumbers::compact($f['DPS']['display']);
  $estimate=$f['DPS']['estimate']??null;
  if($type!=='heavy_weapon_gadget'&&($f['DPS']['resolution']??'')==='estimated'&&is_numeric($estimate)&&$estimate>=100000&&$estimate<1e7)
   $f['DPS']['display']='≈'.number_format(round($estimate/($estimate>=1e7?1e6:1000))).($estimate>=1e7?'M':'k');
  // Ordinary six-digit DPS rounds. Heavy ordnance truncates independently.
  if($native)foreach(['Recharge rate','Healing','Instant Heal','Heal Over Time'] as $label){
   if(!isset($f[$label]['display']))continue;
   $f[$label]['display']=preg_replace_callback('~^(≈?)([0-9,]+)(?=/s$| over |$)~u',static function($m)use($label){
    $amount=(float)str_replace(',','',$m[2]);
    if($label==='Recharge rate')return $amount>=1e5&&$amount<1e7?$m[1].number_format(round($amount/1000)).'k':$m[0];
    if($amount<1e7||$amount>9007199254740991)return $m[0];
    return $m[1].number_format(round(f32(f32($amount)/1e6))).'M';
   },$f[$label]['display']);
  }
  $rawDps=$f['DPS']['value']??null;
  if(str_starts_with($type,'weapon_')&&is_numeric($rawDps)&&$rawDps>=100000&&$rawDps<1000000&&($f['DPS']['resolution']??'')==='resolved')
   $f['DPS']['display']=number_format(round($rawDps/1000)).'k';
  $headline=$f['DPS']??$f['Healing']??null;
  if(($headline['label']??null)==='Healing')$headline['display']=CardNumbers::compact($headline['display']);
  $main=array_intersect_key($f,$this->spec['icons']);$wide=[];
  foreach(['Critical damage','Damage radius','Ammo per shot'] as $k)if(isset($main[$k])){$wide[]=$main[$k];unset($main[$k]);}
  if($type==='heavy_weapon_gadget'&&isset($main['Cooldown']))$main=['Cooldown'=>$main['Cooldown']]+$main;
  if($mode==='native')foreach(['Shock','Corrosive','Fire','Radiation'] as $element){
   $key=$element.' damage';
   if(isset($f[$key]['display']))$f[$key]['display']=preg_replace_callback('~^≈?[0-9,]+(?= DMG/s$)~u',fn($m)=>CardNumbers::compact($m[0]),$f[$key]['display']);
  }
  if($native&&isset($f['Secondary elemental damage']['display'])){
   $f['Secondary elemental damage']['display']=preg_replace_callback('~^(≈?)([0-9,]+)(?= DMG/s$)~u',static function($m){
    $v=(float)str_replace(',','',$m[2]);
    return $v>=1e5&&$v<1e7?$m[1].number_format(round($v/1000)).'k':$m[0];
   },$f['Secondary elemental damage']['display']);
  }
  $banners=$this->banners($f);
  if($native)foreach($banners as $j=>$banner)$banners[$j][1]=preg_replace('/^Alt fire · /u','',$banner[1]);
  $firmware=count($item['presentation']['firmware'])===1?$item['presentation']['firmware'][0]:null;
  if(($f['Firmware']['resolution']??null)==='estimated'){
   foreach($item['presentation']['firmware'] as $fw)if($fw['ref']===$f['Firmware']['source']){
    $firmware=['name'=>$f['Firmware']['display']]+$fw;
    break;
   }
  }
  $red=$f['Red text']['display']??'';
  // The italic font lacks an approximation glyph.
  if(str_starts_with($red,'≈'))$red='Estimated - '.substr($red,3);
  $redLines=$red?$this->wrap($red==='Unresolved'?'Red text unresolved':$red,599,31,0xf33a47,'mediumitalic'):[];
  $partial=$item['presentation']['partialTitle']??null;$name=$item['name']??$partial??$typeLabel;$note=$item['name']?'':($partial?'Full name unresolved':'Item name unresolved');
  if($estimatedName){
   $name=$f['Name']['estimate'];$note='Estimated name';
   if(mb_strlen($name)>512)
    $name=preg_replace_callback('/(\S+)(?: \1(?= |$)){2,}/u',static fn($m)=>$m[1].' ×'.(1+substr_count($m[0],' ')),$name)??$name;
  }
  $title=$this->wrap($name,$pearl?476:621,$pearl?35:30,$pearl?0xe3dbd4:0xffffff,'demi');
  $header=98+count($title)*40+($note?24:0)+($headline?42:0);
  $dense=count($skills)>16;
  $cols=$dense?6:4;$pitch=$dense?60:106;
  foreach($skills as $skill){
   $box=imagettfbbox(($dense?23:30)*.75*$scale,0,self::font('demi'),$skill[3]);
   $cols=min($cols,max(1,(int)floor(794/(($dense?69:100)+ceil(($box[2]-$box[0])/$scale)))));
  }
  $compact=$type==='classmod'&&count($effects)>24;
  $pending=false;

  $rows=[];$height=$header+20+($main?106:0)+($wide?70:0)+(int)ceil(count($skills)/$cols)*$pitch+count($banners)*60+(!empty($firmware['name'])?82:0)+84+($redLines?count($redLines)*38+16:0);
  $denseCores=count(array_filter($effects,fn($e)=>str_starts_with(strtolower($e[5]??''),"ui_stat'uistat_enh_core_")))>=24;
  foreach($effects as $effect){
   [$text,$file,$muted,$warning]=$effect;
   $core=$type==='enhancement'&&!$muted&&str_starts_with(strtolower($effect[5]??''),"ui_stat'uistat_enh_core_");
   if($core)$file=$icon??'_shared/assets/ico_ui_art_item_card_type/ico_art_item_card_enhancement.png';
   $gutter=$core?56:($this->asset($file)?94:0);$size=$muted?21:($pearl?26:23);$step=$muted?29:($pearl?36:32);
   if($compact)$text=preg_replace('~^(\[secondary\][^\[]+\[/secondary\]) is increased by \[secondary\](\+[\d.]+%)\[/secondary\]$~','$2 $1',$text);
   $short=$compact&&!$gutter&&!$warning&&!$muted&&preg_match('/^[+-][0-9]/',$text);
   if($short){$size=20;$step=25;}
   if($denseCores&&str_starts_with(strtolower($effect[5]??''),"ui_stat'uistat_enh_core_")){
    $size=$native?22:20;$step=$native?30:27;
   }elseif($native&&!$muted){
    $size=(int)round($size*1.36);
    $step=(int)round($step*1.36);
   }
   $lines=$this->wrap($text,($short?381:786)-$gutter-($core?12:0),$size,0xbacbd0,'medium',$muted);
   $h=max($step*count($lines),$gutter?78:0)+($gutter?16:12);
   $right=$short&&$pending;
   if($right){
    $left=array_key_last($rows);
    $height+=max(0,$h-$rows[$left][5]);
    $h=$rows[$left][5]=max($h,$rows[$left][5]);
   }else $height+=$h;
   $pending=$short&&!$right;
   $rows[]=[$lines,$file,$gutter,$size,$step,$h,$muted,$right];
   if($warning){
    $lines=$this->wrap($warning,786,18,0x9aabb1);
    $leading=$muted?25:26;$h=count($lines)*$leading+12;$rows[]=[$lines,null,0,18,$leading,$h,false,false];$height+=$h;
   }
  }
  if($webpWidth!==null){
   require_once __DIR__.'/CodesImage.php';
   if($scale!==1||!in_array($webpWidth,[546,850],true)||!CodesImage::supported())throw new InvalidArgumentException();
  }
  $this->start($height,$scale,$webpWidth!==null);
  $this->sprite(self::ART.'item_card_background.png',0,0,850,$height);
  $this->header($id,$title,$header,$headline,$item['level'],$icon,$typeLabel,$note);
  $y=$header+14;
  if($main){$this->tiles($main,$y,false,$pearl,$native);$y+=106;}
  if($wide){$this->tiles($wide,$y,true,$pearl,$native);$y+=70;}
  foreach(array_chunk($skills,$cols) as $group){
   $w=794/count($group);
   foreach($group as $index=>[$points,$file,$key,$rank]){
    $x=28+$w*$index;
    $this->box($x,$y,$w-4,$dense?55:95,0x133341);
    $this->sprite(self::ART.'item_card_primary_stat_background.png',$x,$y,$w-4,$dense?55:95);
    $box=imagettfbbox(($dense?23:30)*.75*$this->s,0,self::font('demi'),$rank);
    $left=$x+($w-4-($dense?56:86)-($box[2]-$box[0])/$this->s)/2;
    if(!$file){
     $this->text('?',$left+($dense?24:39),$y+($dense?35:54),$dense?23:30,0x9aabb1,'demi','center');
     $color=0xe8edf1;
    }else $color=$this->skillBadge($file,$key,$left,$y+($dense?3:8),$dense?49:78);
    $this->text($rank,$left+($dense?56:86),$y+($dense?35:54),$dense?23:30,$color,'demi');
   }
   $y+=$pitch;
  }
  $y+=6;
  foreach($banners as [$element,$label]){
   $color=hexdec(ltrim($this->spec['elements'][$element]??'ffffff','#'));
   $this->slice(self::ART."item_card_element_backing_$element.png",28,$y,794,48,16,9);
   $this->sprite("_shared/assets/ico_ui_art_elemental_damage/ico_ui_art_elemental_$element.png",max(30,(801-self::width($label,23))/2),$y+8,33,33,true,$color);
   // An estimated chance can follow either resolved or estimated damage.
   if(str_contains($label,' | ≈')){
    [$left,$right]=explode(' | ',$label,2);
    $left.=' | ';
    $measure=static fn($s)=>str_starts_with($s,'≈')?self::width(substr($s,3),23)+23*.65:self::width($s,23);
    $width=$measure($left)+$measure($right);
    $size=23*min(1,724/$width);
    $x=449-$width*$size/46;
    $this->rating($left,$x,$y+32,$size,$color);
    $this->rating($right,$x+$measure($left)*$size/23,$y+32,$size,$color);
   }else $this->rating($label,449,$y+32,23,$color,'medium','center',724);
   $y+=60;
  }
  foreach($rows as [$lines,$file,$gutter,$size,$step,$h,$muted,$right]){
   if($right)$y-=$h;
   if($gutter===56){
    $panel=$h-16;
    $this->slice(self::ART.'item_card_primary_stat_background.png',28,$y,794,$panel,12,floor($panel/2));
    $this->sprite($file,42,$y+($panel-32)/2,32,32,true);
   }elseif($gutter){
    $this->slice(self::ART.'item_card_secondary_stat_background.png',32,$y,78,78,25,25,null,.49,0,1,$muted);
    $this->sprite($file,40,$y+8,62,62,true,null,1,$muted);
   }
   $base=$y+($h-($gutter?16:12)-count($lines)*$step)/2+($step+$size*.68)/2;
   foreach($lines as $j=>$line)$this->line($line,32+($right?400:0)+$gutter,$base+$j*$step,$size,'medium',false,$muted);
   $y+=$h;
  }
  if(!empty($firmware['name'])){
   $this->slice(self::ART.'separator_separator_9slice.png',28,$y,794,4,22,0,null,0);
   $has=$this->sprite($firmware['icon'],31,$y+9,65,57);$left=$has?109:32;
   $this->text($firmware['name'],$left,$y+($native?32:29),$native?27:23,0x57d5fa,'medium','left',$native?665-$left:820);
   $this->text('+1 toward 3',818,$y+($native?29:26),$native?21:18,0x57d5fa,'medium','right');
   $step=(818-$left)/3;
   $stripe=$this->asset('_shared/assets/ui_art_misc_assets/large_diagonal_lines.png',0x9fadb0,.3)
      ??$this->asset(self::ART.'hash_lines_pattern_white.png',null,.3);
   if($stripe){
    $h=$this->xy(12);$w=max(1,(int)round($h*imagesx($stripe)/imagesy($stripe)));
    $tile=imagescale($stripe,$w,$h,IMG_BILINEAR_FIXED);
    imagesettile($this->im,$tile);
   }
   for($i=0;$i<3;$i++){
    $x=$left+$i*$step;
    $this->box($x,$y+43,$step-6,12,$i?0x294450:0x57d5fa);
    if($stripe)$this->box($x,$y+43,$step-6,12,IMG_COLOR_TILED);
   }
   $y+=82;
  }
  if($redLines){
   $this->slice(self::ART.'separator_separator_9slice.png',28,$y-8,794,4,22,0,null,0);
   // Center the ink between the divider and footer, including descenders.
   $bounds=fn($line)=>imagettfbbox(31*.75*$scale,0,self::font('mediumitalic'),implode(' ',array_column($line,1)));
   $first=$bounds($redLines[0]);$last=$bounds($redLines[count($redLines)-1]);
   $baseline=($y-8+$height-70-(count($redLines)-1)*38-($first[7]+$last[1])/$scale)/2;
   foreach($redLines as $j=>$line)$this->line($line,425,$baseline+$j*38,31,'mediumitalic',true);
  }
  $this->box(18,$height-70,814,52,$pearl?0x123441:0x244456);
  $man=strtolower($id['manufacturer']??'');
  if($man&&!$this->sprite('_shared/assets/ui_art_manufacturer_logos/ui_art_manu_itemcard_logotype_'.$man.'.png',28,$height-67,245,45))
   $this->text($id['manufacturer'],32,$height-36,$pearl?35:30,0xe8edf1,'demi');
  $this->signature($height-61,$brand,$pearl);
  if($webpWidth!==null)return CodesImage::encode($this->im,$webpWidth);
  ob_start();imagepng($this->im);return ob_get_clean();
 }
}



