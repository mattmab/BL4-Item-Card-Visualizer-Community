<?php
declare(strict_types=1);
require_once __DIR__.'/StatPoints.php';
final class Magazine {
 // A pair of distinct Jakobs shotgun magazine definitions selects the double-barrel
 // magazine ahead of either regular alternative. Repeated sources are a separate case.
 static function pairedIndex(array $rows,array $r):?int{
  // Cross-family controls only agree in the Daedalus sniper-ammo switch context.
  $keys=[];
  foreach($r['model']['parts'] as $p)if(count($p['candidates'])===1)$keys[]=strtolower($p['candidates'][0]['key']);
  if(!in_array('part_underbarrel_05_ammoswitcher',$keys,true)||!in_array('part_secondary_ammo_sr',$keys,true))return null;
  if(count($rows)!==2)return null;
  $names=[];
  foreach($rows as $e){
   $a=$e['proposed']??null;
   if(strtolower($a->datatable??'')!=="gbx_ue_data_table'weapon_sg_magazine_init'"||!is_numeric($e['cookedValue']))return null;
   $names[]=strtolower($a->rowname??'');
  }
  $i=array_search('jak_mag_01_b02',$names,true);
  return $i!==false&&in_array($names[1-$i],['jak_mag_01_b01','jak_mag_02'],true)?$i:null;
 }
 private StatPoints $points;
 function __construct(PDO $db){$this->points=new StatPoints($db);}
 function values(array $r,array $effects,bool $heavy):array{
  $key="attribute'weapon_max_loaded_ammo'";$heatKey="attribute'weapon_shots_to_overheat'";
  $mods=$active=[];$known=true;
  foreach($r['aspects'] as $aspect){
   $a=$aspect['value'];if(!((int)($a->usemodebitmask??1)&1))continue;
   if(!in_array($a->bremovefromusemodes??null,[true,'true'],true))$active[strtolower($a->inv_aspect??'')]=true;
   foreach(is_array($a->statmodifiers??null)?$a->statmodifiers:[] as $mod){
    if(preg_match('/^(mag_?size|max_loaded_ammo)$/i',$mod->stattagname??''))$known=false;
    $mods[]=$mod;
   }
  }
  $pre=$post=$plus=$minus=0.0;$scales=[];$last=$primary=null;
  foreach($effects[$key]??[] as $e){
   $op=$e['operation'];
   if($op==='OverrideBaseValue'){$last=$e;if($e['useModeMask']===1)$primary=$e;continue;}
   $v=PrimaryMode::operand($e,$op==='ScaleMultiply'?1:null);
   if($v===null){$known=false;continue;}
   if($op==='ScaleMultiply')$scales[]=$v;
   elseif($op===null){if($v<0)$minus+=$v;else $plus+=$v;}
   elseif($op==='PreAdd')$pre+=$v;
   elseif($op==='PostAdd')$post+=$v;
   else $known=false;
  }
  $caps=array_values(array_filter($effects[$key]??[],fn($e)=>$e['operation']==='OverrideBaseValue'));
  $pair=self::pairedIndex($caps,$r);
  if($pair!==null&&$caps[0]['useModeMask']===1&&$caps[1]['useModeMask']===1)$primary=$caps[$pair];
  $selected=$primary??$last;$base=$selected['cookedValue']??null;
  if($heavy&&($selected['tableCell']??null)==='absent'&&preg_match('/^MagazineSize_Value_/i',$selected['proposed']->columnname??''))
   $base=$this->points->heavyDefault($selected['proposed'],$r['formula']);
  $heatEffects=$effects["attribute'weapon_heat_impulse'"]??[];
  $heat=isset($active['cov_weapon_heat'])||(isset($active['weapon_heat'],$active['cov_repair'])&&($selected['tableCell']??null)==='absent'&&in_array('OverrideBaseValue',array_column($heatEffects,'operation'),true));
  // Base 30 before scaling. Detached controls 20261213T014849712380Z and 015021277360Z.
  // No inference for a present but unreadable override or a heat magazine.
  $families=array_map('strtolower',array_column($r['model']['inventory']['chain'],'key'));
  // Preserve the original prefix operands until naming baselines are independently established.
  if(!$heavy&&!$heat&&!array_filter($heatEffects,fn($e)=>$e["operation"]!=="ScaleMultiply"||!($e["cookedValue"]>0))&&$selected===null&&
     (empty($r['namingContext'])||(empty($effects[$key])&&in_array('dad_ps',$families,true)))&&
     array_intersect(['dad_ps', 'jak_ps', 'ord_ps', 'ted_ps', 'tor_ps', 'bor_sg', 'dad_sg', 'jak_sg', 'mal_sg', 'ted_sg', 'tor_sg', 'dad_ar', 'ted_ar', 'ord_ar', 'vla_sr', 'tor_ar', 'vla_ar', 'bor_sm', 'dad_sm', 'mal_sm', 'vla_sm', 'bor_sr', 'jak_sr', 'mal_sr', 'ord_sr', 'jak_ar'],$families))
   $base=30.0;
  // New implicit capacities do not establish conversion and thrown-reload cycle operands.
  $guard=$base!==null&&$selected===null&&(!empty($effects[$key])||!in_array('dad_ps',$families,true))&&
    (array_filter($effects["attribute'weapon_projectile_per_shot'"]??[],fn($e)=>str_starts_with(strtolower($e['part']??''),'part_secondary_'))||
     array_filter($effects["attribute'weapon_reload_time'"]??[],fn($e)=>str_starts_with(strtolower($e['part']??''),'part_mag_ted_thrown_')));
  $out=['newImplicitCapacity'=>$base!==null&&$selected===null&&(!empty($effects[$key])||!in_array('dad_ps',$families,true)),'unverifiedImplicitCycle'=>(bool)$guard,$key=>null,$heatKey=>null,'usesHeatMagazine'=>$heat];
  $rows=$effects[$key]??[];
  if($heavy&&$known&&!$caps&&!$heatEffects&&$post>0&&$scales&&
     !array_filter($rows,fn($e)=>!in_array($e['operation'],['ScaleMultiply','PostAdd'],true)||!is_numeric($e['cookedValue']))&&
     !array_filter($mods,fn($m)=>strtolower($m->stattagname??'')==='magazine_size')){
   $scaled=30.0;foreach($scales as $scale)$scaled*=$scale;
   if($scaled>0&&is_finite($scaled+$post))$out['heavyCapacity']=ceil($scaled+$post);
  }
  if($heat&&($selected['tableCell']??null)==='absent'&&count(array_filter($rows,fn($e)=>$e['operation']==='OverrideBaseValue'))===1&&
    !array_filter($rows,fn($e)=>!in_array($e['operation'],['OverrideBaseValue','ScaleMultiply',null],true)||($e['operation']!=='OverrideBaseValue'&&PrimaryMode::operand($e,$e['operation']==='ScaleMultiply'?1:null)===null))){
   $factor=array_product($scales);
   if($factor>0)$out['heatRatio']=$this->points->apply($factor*(1+$plus)/(1-$minus),$r,$mods,'magazine_size','Max_Loaded_Ammo');
  }
  if($known&&$base!==null&&$selected!==null&&!array_filter($mods,fn($m)=>strtolower($m->stattagname??'')==='magazine_size'))
   $out['capacityWithoutPoints']=true;
  if($known&&$base!==null){
   $x=$base+$pre;foreach($scales as $scale)$x*=$scale;
   $n=$this->points->apply($x*(1+$plus)/(1-$minus),$r,$mods,'magazine_size','Max_Loaded_Ammo');
   if($n!==null&&$n+$post>0&&count($caps)>1&&count(array_unique(array_filter(array_column($caps,'cookedValue'),'is_numeric')))>1){
    $sources=$extra=[];
    foreach($r['aspects'] as $a){
     $v=$a['value'];if((int)($v->usemodebitmask??0)!==2)continue;
     $part=strtolower($a['part']??'');
     if(!empty($v->usemodetag))$sources[$part]=true;
     if($part==='part_underbarrel_secondbarrel_acc_b')foreach($v->statmodifiers??[] as $mod)
      if(strtolower($mod->stattagname??'')==='magazine_size')$extra[]=$mod;
    }
    if(count($sources)===1&&isset($sources['part_underbarrel_07_dualdamage'])&&$extra){
     $projected=$this->points->apply($x*(1+$plus)/(1-$minus),$r,[...$mods,...$extra],'magazine_size','Max_Loaded_Ammo');
     if($projected!==null&&is_finite($projected+$post)&&ceil($projected+$post)>ceil($n+$post))$out['sharedCapacity']=ceil($projected+$post);
    }
   }
   if($n!==null&&is_finite($n+$post)){if(!empty($r['namingContext']))$out['beforeCeil']=$n+$post;
    $out[$key]=ceil($n+$post);$out["usesHeatMagazine"]=false;return $out;}
  }
  if(!isset($active['cov_weapon_heat'])&&!(isset($active['weapon_heat'],$active['cov_repair'])&&($selected['tableCell']??null)==='absent'))return $out;
  $bases=$scales=[];$plus=$minus=0.0;
  foreach($effects["attribute'weapon_heat_impulse'"]??[] as $e){
   $op=$e['operation'];$v=PrimaryMode::operand($e,$op==='ScaleMultiply'?1:null);
   if($v===null)return $out;
   if($op==='OverrideBaseValue'){if(!in_array((float)$v,$bases,true))$bases[]=(float)$v;}
   elseif($op==='ScaleMultiply')$scales[]=$v;
   elseif($op===null){if($v<0)$minus+=$v;else $plus+=$v;}
   else return $out;
  }
  $preview=count($bases)>1;
  if($preview){
   foreach($effects["attribute'weapon_heat_impulse'"] as $e){
    $tail=PrimaryMode::operand($e,null);
    if($e['operation']!=='OverrideBaseValue'||!($tail>0)||!preg_match('/^part_mag_/i',$e['part']))return $out;
   }
   $heatKeyOut='heatPreview';
  }elseif(!$bases)return $out;
  $x=$preview?$tail:$bases[0];foreach($scales as $scale)$x*=$scale;
  $factor=$this->points->apply(1,$r,$mods,'magazine_size','Heat_Per_Shot');
  if($factor>0&&$x>0){
   $impulse=$x*(1+$plus)/(1-$minus)/min(2,$factor);$f=$r['formula'];
   // Float32 UI path only. Leave the cycle operand unchanged.
   if(!$preview&&!$plus&&!$minus&&f32(min(2,$factor))>0){
    $tileImpulse=f32(f32($x)/f32(min(2,$factor)));
    if($tileImpulse>0&&is_finite($tileImpulse)&&is_finite(f32(1/$tileImpulse)))$out['heatTile']=f32(1/$tileImpulse);
   }
   $out[$heatKeyOut??$heatKey]=Expression::run($f->resolver($heatKey)->expression??null,
    fn($ref)=>strtolower($ref)==="attribute'weapon_heat_impulse'"?$impulse:null,
    fn($addr)=>StatPoints::number($f->lookup($addr)->value??null));
  }
  return $out;
 }
}

