<?php
declare(strict_types=1);
require_once __DIR__.'/MagazineTile.php';
require_once __DIR__.'/CardNumbers.php';
require_once __DIR__.'/Shield.php';

final class CardTiles {
 static function build(Inventory $i,array $r,Presentation $ui,array $rows,array $name,?array &$trace=null):array {
  $chain=array_column($r['model']['inventory']['chain'],'key');
  $has=static fn($key)=>in_array($key,$chain,true);
  $tiles=[];
  $add=static function($label,$text,$full=null,$value=null)use(&$tiles){
   if($text==='Unresolved'||$text==='')$text=null;
   if($full==="Unresolved")$full=null;
   $tiles[]=['value'=>$value,'label'=>$label,'text'=>$text,'full'=>$full??$text,'resolved'=>$text!==null];
  };
  if($has('Weapon')){
   // A late composition lost its rarity label in detached controls.
   // Preserve every part, but do not publish the disputed stat-point context.
   $comps=$r['model']['composition']['candidates']??[];
   $firstKeys=array_map('strtolower',array_column($r['model']['parts'][0]['candidates']??[],'key'));
   $late=count($comps)===1&&!in_array(strtolower($comps[0]['key']),$firstKeys,true);
   $mode=$i->primaryMode();

   $repeatB=false;
   if(!$late && count($comps)===1 && in_array((string)$r['type'],['9','20'],true)){
    $bp=[];
    foreach($r['model']['parts'] as $part){
     if(count($part['candidates'])!==1){$bp=[];break;}
     $bp[]=$part['scope'].':'.strtolower($part['candidates'][0]['key']);
    }
    $bm=implode(',',array_filter($bp,static fn($k)=>str_contains($k,':part_mag_')));
    $burstB=($bp[0]??'')==='20:comp_05_legendary_raiden' && in_array('20:part_barrel_01_raiden',$bp,true) &&
     preg_match('/^20:part_mag_05_borg,(?:2:part_mag_05_borg_barrel_01,20:part_mag_borg_barrel_0([12])(?:,20:part_mag_borg_barrel_0\1)?|2:part_mag_05_borg_barrel_01,2:part_mag_05_borg_barrel_01,20:part_mag_borg_barrel_0[12])$/D',$bm);
    $repeatB=($bp[0]??'')==='9:comp_05_legendary_tkswave' && in_array('8:part_barrel_01_bod',$bp,true) &&
     in_array('14:part_barrel_01_murder',$bp,true) && in_array('289:part_barrel_02_gammavoid',$bp,true) &&
     preg_match('/^9:part_mag_01_b02,(?:18:part_mag_02,){3}(?:20:part_mag_borg_barrel_0([12]),20:part_mag_borg_barrel_0(?!\1)([12]),20:part_mag_borg_barrel_0\2|20:part_mag_borg_barrel_0([12]),(?:20:part_mag_borg_barrel_0\3,)?20:part_mag_borg_barrel_0(?!\3)[12])$/D',$bm);
    if($burstB)$r['firstB']=true;
   }
   $v=$mode->values($r);
   if($repeatB && ($v['displayShotCost']??null)==1 && ($v['cadence']['burstCount']??null)==1 &&
      preg_match('/^9:part_mag_01_b02,(?:18:part_mag_02,){3}20:part_mag_borg_barrel_0([12]),20:part_mag_borg_barrel_0(?!\1)([12]),20:part_mag_borg_barrel_0\2$/D',$bm))
    $cycleB=[$v['reloadContext']['mixedLoopBase']??null,$v['dps']['charge']??null];
   elseif($repeatB && ($v['displayShotCost']??null)==1 && ($v['cadence']['burstCount']??null)==1)
    $shortD=[$v['reloadContext']['orderedTiming']??null,$v['dps']['charge']??null];
   [$label,$number,$display]=MagazineTile::resolve($r,$mode,$v);
   if(isset($v['displayCycle']))$v['dps']=$v['displayCycle'];
   $add('DPS',$v['dps']['headline']??null,$v['dps']['text']??null,$v['dps']['value']??null);
   $displayDamage=$v;
   if(!$late&&isset($v['crossDamage']))$displayDamage=array_replace($v,$v['crossDamage']);
  if(isset($v['orderedDisplay']))$displayDamage=array_replace($v,$v['orderedDisplay']);
   $add('Damage',PrimaryDamage::text($r,$displayDamage),null,PrimaryDamage::displayValue($r,$displayDamage));
   // Distinguish a known projectile count from uncertain damage scaling.
   // Estimates never feed the evaluator, naming, or resolved-field counts.
   $pellets=$v["attribute'weapon_projectile_per_shot'"]??null;
   if(!$late&&!$has('heavy_weapon_gadget')&&!empty($v['ambiguousProjectileEffects'])&&
      $pellets>1&&is_finite($pellets)&&floor($pellets)==$pellets&&!isset($v['orderedDisplay'])){
    $probe=$v;$probe['ambiguousProjectileEffects']=false;
    $damage=PrimaryDamage::displayValue($r,$probe);
    if($damage>0){
     $tiles[1]['projectiles']=$pellets;
     $tiles[1]['preview']='Unresolved × '.number_format($pellets);
    }
   }
   if(!$late&&!$has('heavy_weapon_gadget')&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $trial=$v['trialMode']??$v;
    $x=$trial["attribute'weapon_damage'"]??null;
    $p=$trial["attribute'weapon_projectile_per_shot'"]??null;
    $cycle=$v['trialCycle']??$trial['dps'];
    $n=$cycle['trial']??$cycle['timingEstimate']??(!empty($cycle['displayTail'])&&!$tiles[1]['resolved']?null:($cycle['longCycle']??null))??$cycle['beamCycle']??$cycle['heatCycle']??$cycle['explicitCycle']??$cycle['projectedSingleCycle']??$cycle['defaultCycle']??$cycle['inferredCycle']??$cycle['droneCycle']??$cycle['rocketCycle']??$cycle['heatBeam']??$cycle['armyCycle']??$cycle['loopDps']??null;
    $defaultPellet=!empty($trial['defaultPellet'])&&$p===null;
    if($defaultPellet||!empty($cycle['beamEstimate']))$p=1;
    if(!$tiles[1]['resolved']&&$x>0&&is_finite($x)&&$p>=1&&floor($p)==$p&&is_finite($p)){
     $tiles[1]['estimate']=$x;
     $tiles[1]['projectiles']=$p;
     $tiles[1]['preview']='≈'.number_format($x).($p>1?' × '.number_format($p):'');
     $tiles[1]['assumption']=$defaultPellet?'Missing projectile table row. Assumes the single-projectile field default and selected cycle timing.':(!empty($cycle['beamEstimate'])?'Assumes one continuous beam without additional pellets. Uses selected timing and scaled charge when needed.':'Uses the preferred projectile source and scoped modifiers. Competing effects may differ.');
    }
    if(!$tiles[0]['resolved']&&($tiles[1]['resolved']||isset($tiles[1]['estimate']))&&$n>0&&is_finite($n)){
     $tiles[0]['estimate']=$n;
     $tiles[0]['preview']='≈'.number_format(floor($n+0.5));
     if(isset($cycle['loopDps'])&&$n===$cycle['loopDps'])$tiles[0]['assumption']='Assumes a single-round reload loop with separate shared and mode bonuses and no extra charge delay. Mixed feed and charge priority remain uncertain.';
     elseif(isset($cycle['armyCycle'])&&$n===$cycle['armyCycle'])$tiles[0]['assumption']='Assumes the selected Tediore Army shotgun uses one shot per magazine unit despite zero shot cost. Includes estimated fire rate, reload and charge timing.';
     elseif($defaultPellet)$tiles[0]['assumption']='Missing projectile table row. Assumes the single-projectile field default and selected cycle timing.';
     elseif(isset($cycle['projectedSingleCycle'])&&$n===$cycle['projectedSingleCycle'])$tiles[0]['assumption']=$cycle['turretBeam']?'Assumes one continuous beam at the scaled turret table rate. Negative reload is clamped to zero. Runtime rate overrides and charge timing remain uncertain.':'Uses one uncharged Order projectile and the selected reload cycle. Competing charge behavior may change DPS.';
     elseif(isset($cycle['heatBeam'])&&$n===$cycle['heatBeam'])$tiles[0]['assumption']='Assumes a continuous beam, fractional heat capacity, zero reload and the leading scaled charge. Competing charge timing is uncertain.';
     elseif(!empty($cycle['beamEstimate']))$tiles[0]['assumption']='Assumes one continuous beam without additional pellets. Uses selected timing and scaled charge when needed.';
     elseif(isset($cycle['rocketCycle'])&&$n===$cycle['rocketCycle'])$tiles[0]['assumption']='Uses the turret table with stacked rate modifiers and the leading explicit charge. Runtime rate and charge precedence are uncertain.';
     elseif(isset($cycle['droneCycle'])&&$n===$cycle['droneCycle'])$tiles[0]['assumption']='Assumes one round per shot from the competing barrel defaults. The drone mode specifies zero cost. Uses the selected magazine and reload with no charge delay.';
     elseif(isset($cycle['inferredCycle'])&&$n===$cycle['inferredCycle'])$tiles[0]['assumption']='Assumes one scaled charge per magazine. Uses a one-second base if omitted or treats a same-source negative modifier as proportional. Timing is uncertain.';
     elseif(isset($cycle['explicitCycle'])&&$n===$cycle['explicitCycle'])$tiles[0]['assumption']='Uses the highest-priority explicit charge time scaled by fire-rate points and the selected reload cycle. Charge precedence and timing remain uncertain.';
     elseif(isset($cycle['heatCycle'])&&$n===$cycle['heatCycle'])$tiles[0]['assumption']='Uses fractional heat capacity and the selected reload cycle. If timing conflicts, assumes matching thrown magazines take precedence over the underbarrel. Assumes zero or minimum charge.';
     elseif(!empty($cycle['finalRipper'])&&!isset($cycle['trial'])&&isset($cycle['longCycle']))$tiles[0]['assumption']='Estimates DPS from the final magazine override and Ripper charge timing. Reload precedence and scaling are uncertain.';
     elseif(!empty($cycle['orderTap'])&&!isset($cycle['trial'])&&isset($cycle['longCycle']))$tiles[0]['assumption']='Assumes an uncharged Order shot with the selected magazine and reload. Charge precedence is uncertain.';
     elseif(!empty($cycle['negligibleReload'])&&isset($cycle['longCycle']))$tiles[0]['assumption']='Assumes negligible reload in a long cycle because all reload sources round to zero. Charge timing is estimated.';
     elseif(!empty($cycle['clampedTiming']))$tiles[0]['assumption']='Assumes zero reload at the display clamp and zero charge after fire-rate scaling.';
     elseif(!isset($cycle['trial'])&&isset($cycle['longCycle']))$tiles[0]['assumption']='Uses the selected magazine cycle and available reload timing. Uses selected charge timing when available, otherwise assumes a one-second base scaled by fire-rate points. Competing modes may change DPS.';
     elseif(isset($cycle['commonTime']))$tiles[0]['assumption']='Uses the common scaled charge time across competing sources and the selected reload cycle. Source precedence is uncertain.';
     elseif(!empty($cycle['projectedTap'])&&!isset($cycle['trial']))$tiles[0]['assumption']='Uses the uncharged Order shot and selected reload cycle. Competing charge timing remains uncertain.';
     elseif(!empty($cycle['splitTiming'])&&!isset($cycle['trial']))$tiles[0]['assumption']='Uses matching final magazine overrides and separate mode speed factors in a long firing cycle. Mode and charge timing remain uncertain.';
     elseif(!empty($cycle['orderedTiming'])&&!isset($cycle['trial']))$tiles[0]['assumption']='Uses the final explicit reload override before display rounding and the selected cadence. Charge timing and source order remain uncertain.';
     elseif(!empty($cycle['cyclic']))$tiles[0]['assumption']='Uses cyclic cadence for the Ripper burst override and the installed reload cycle. Uncertain charge uses a scaled one-second base.';
     else $tiles[0]['assumption']=!isset($cycle['trial'])?'Uses the installed cycle and selected magazine reload. Uncertain Ripper charge uses a one-second comparison base scaled by fire-rate points.':'Uses the selected mode and installed firing cycle. Reload, burst or modifier precedence is uncertain.'.
       (($cycle['cycle']===null||$cycle['cycle']<0)?' Assumes zero reload.':'');
    }
   }
   $add('Accuracy',Accuracy::text($v['accuracy']??null),null,$v['accuracy']??null);
   if($has('Weapon_AI_CustomBase')&&!$late&&!isset($v['accuracy'])&&!$r['model']['inventory']['unresolved']&&
      (!$r['model']['composition']['unresolved']||$r['model']['composition']['unresolved']==='No encoded composition')&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&
      !array_filter($r['inputs'],fn($e)=>preg_match('/weapon_(spread|accuracy_impulse|sway)_ui_weight/i',$e['attribute']??'')))
    $tiles[array_key_last($tiles)]+=['estimate'=>0,'preview'=>'≈0%','assumption'=>'AI item without UI accuracy weights. Estimates the native zero display only. This does not measure shot accuracy.'];
   $aiRate=$v['cadence']['aiRate']??null;
   // Cycle timings require a selected composition. A raw mode's rate
   // alone does not establish the active cadence or reload behavior.
   if(!empty($r['model']['composition']['unresolved'])){
    unset($v['cadence'],$v['reload'],$v['reloadContext']);
   }
   $seconds=$v['reload'][1]??null;
   $replacement=null;
   if($seconds===null && !empty($v['reloadContext']['removed'])){
    $matches=array_values(array_filter($rows,static fn($row)=>
     str_starts_with(strtolower($row['ref']),"ui_stat'uistat_reload_speed_") &&
     $row['visibility']==='visible' && strtolower($row['group']??'')==="ui_stat_group'primary'" &&
     $row['textState']==='resolved' && !empty($row['display'])));
    if(count($matches)===1)$replacement=$matches[0]['display'];
   }
   if(!$has('heavy_weapon_gadget'))$add('Reload',$seconds===null?$replacement:number_format($seconds,1,'.','').'s',null,$seconds);
   $beamTime=$v['trialCycle']['thrownPreview']??$v['trialMode']['dps']['thrownPreview']??$v['dps']['thrownPreview']??null;
   if($seconds===null&&$beamTime>0)$v['reloadContext']['splitPreview']=$beamTime;
   if(!$has('heavy_weapon_gadget')&&isset($v['reloadContext']['splitPreview'])&&($seconds===null||$seconds==0)){
    $estimate=$v['reloadContext']['splitPreview'];
    $tiles[array_key_last($tiles)]=['label'=>'Reload','resolved'=>false,'text'=>null,'full'=>null,'value'=>null,
     'estimate'=>$estimate,'preview'=>'≈'.number_format($estimate,1,'.','').'s','assumption'=>isset($v['reloadContext']['mixedLoop'])?'Assumes one round per single-load step and separate shared and mode reload bonuses. Mixed feed selection is uncertain.':($beamTime>0?'Assumes the final thrown magazine, proportional reload adjustment and separate shared and mode bonuses.':'Uses matching final magazine overrides with shared and firing-mode reload bonuses applied separately. Cycle timing remains uncertain.')];
   }
   $projected=$v['reloadContext']['magazineSeconds']??null;
   if(!$has('heavy_weapon_gadget')&&!$late&&$seconds===null&&!$replacement&&!isset($v['reloadContext']['splitPreview'])&&
      $projected>0&&is_finite($projected)&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved']))
    $tiles[array_key_last($tiles)]+=['estimate'=>$projected,'preview'=>'≈'.number_format($projected,1,'.','').'s','assumption'=>'Uses the last primary magazine with mode-specific reload points. Override precedence is uncertain. This estimate does not determine DPS.'];

   // Use the detached cyclic operand only for the established primary pairs.
   if(!$late && count($comps)===1 && ($v['cadence']['rate']??0)>0 && ($v['cadence']['burstCount']??0)==1){
    $sources=[];$barrels=[];
    foreach($r['model']['parts'] as $part){
     if(count($part['candidates'])!==1){$sources=[];break;}
     $key=strtolower($part['candidates'][0]['key']);
     if(preg_match('/^part_barrel_[0-9]+(?:_[a-z]{2,})?$/D',$key))$barrels[]=$part['scope'].':'.$key;
     if(preg_match('/^part_mag_(?:05_)?borg_(?:barrel_0[12]|clarity)$/D',$key))$sources[]=$part['scope'].':'.$key;
    }
    $pair=implode(',',$sources);
    if(((string)$r['type']==='2' && $barrels===['2:part_barrel_02_soulsurvivor'] && preg_match('/^20:part_mag_borg_barrel_01,2:part_mag_05_borg_barrel_0[12]$/D',$pair)) ||
       ((string)$r['type']==='25' && $barrels===['25:part_barrel_01_asher'] && $pair==='25:part_mag_05_borg_clarity,25:part_mag_05_borg_barrel_01')){
     $loser=explode(':',$sources[1])[1];
     $probe=$r;
     $probe['inputs']=array_filter($r['inputs'],static fn($q)=>strtolower($q['part'])!==$loser);
     $probe['model']['parts']=array_values(array_filter($r['model']['parts'],static fn($p)=>strtolower($p['candidates'][0]['key'])!==$loser));
     $alt=$mode->values($probe)['cadence']??[];
     if(($alt['cyclicRate']??0)>0 && isset($alt['rate'],$alt['text']) && abs($alt['rate']-$alt['cyclicRate'])<1e-6)
      $cardRate=$alt;
    }
   }
   $cardRate??=$v['cadence']??[];
   $add('Fire rate',$cardRate['text']??null,null,$cardRate['rate']??null);
   $army=$v['cadence']['armyRate']??$v['trialMode']['cadence']['armyRate']??null;
   $flame=in_array('weapon_ai_custombase',array_map('strtolower',$chain),true)?($v['cadence']['flameRate']??null):null;
   $estimate=$flame??$army??$aiRate??$v['cadence']['turretRate']??$v['trialMode']['cadence']['beamRate']??null;
   if(!$late&&$estimate>0&&is_finite($estimate)&&!$r['model']['inventory']['unresolved']&&
      (!$r['model']['composition']['unresolved']||($aiRate&&$r['model']['composition']['unresolved']==='No encoded composition'))&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    if($flame)$tiles[array_key_last($tiles)]=['label'=>'Fire rate','value'=>null,'text'=>null,'resolved'=>false];
    $tiles[array_key_last($tiles)]+=['estimate'=>$estimate,'preview'=>'≈'.sprintf('%.1F/s',$estimate),'assumption'=>$flame?'Assumes the high-priority AI flamethrower beam uses its observed 2.5/s base before rate modifiers.':($army?'Assumes a 2/s Tediore Army shotgun base from native controls, with the selected mode and fire-rate modifiers.':($aiRate?'Uses the default fire-rate step for an AI item without a manufacturer. Assumes neutral scaling if no composition is encoded.' : 'Uses the turret table rate with its applicable scale, modifiers and fire-rate points. Runtime attribute overrides are uncertain.'))];
   }
   if(!$late&&isset($v['heavyPreview'])&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $t=$v['heavyPreview'];$p=$t["attribute'weapon_projectile_per_shot'"]??null;$x=$t["attribute'weapon_damage'"]??null;
    $est=[2=>!empty($v['previewAccuracyAllowed'])?($t['accuracy']??null):null,3=>$t['cadence']['rate']??null];
    if($x>0&&is_finite($x)&&$p>0&&floor($p)==$p&&($t["attribute'weapon_max_loaded_ammo'"]??$t['heavyCapacity']??0)>0){
     $est[1]=$x;$est[0]=$t['dps']['heavyPreview']??null;
    }
    foreach($est as $j=>$num)if(!$tiles[$j]['resolved']&&$num!==null&&is_finite($num)&&($j===2?$num>=0:$num>0)){
     $tiles[$j]['estimate']=$num;
     $tiles[$j]['preview']='≈'.($j===3?number_format($num,1,'.','').'/s':number_format(floor($num+0.5)).($j===2?'%':($j===1&&$p>1?' × '.number_format($p):'')));
     if($j===1)$tiles[$j]['projectiles']=$p;
     $tiles[$j]['assumption']='Uses the first tied heavy firing mode and its scoped modifiers. Competing modes may change the displayed stats.'.($j<2&&!empty($t['neutralAiScale'])?' Assumes a neutral scale for the omitted AI weapon damage field.':'').($j===0&&!isset($t["attribute'weapon_max_loaded_ammo'"])?' Uses estimated heavy capacity.':'');
    }
   }
   if(isset($trial,$v['trialMode'])&&!isset($v['orderedDisplay'])){
    foreach([2=>[$trial['accuracy']??null,Accuracy::text($trial['accuracy']??null)],
             4=>[$trial['cadence']['rate']??null,$trial['cadence']['text']??null]] as $idx=>[$val,$txt]){
     if(!$tiles[$idx]['resolved']&&$txt&&$val!==null&&is_finite($val)&&($idx===2?$val>=0:$val>0)){
      $tiles[$idx]['estimate']=$val;
      $tiles[$idx]['preview']='≈'.$txt;
      $tiles[$idx]['assumption']='Uses the first tied projectile source. Other sources may change the displayed stat.';
     }
    }
   }
   if($label==='Magazine'&&$number===null&&!$late&&isset($v['heavyCapacity'])&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $cap=$v['heavyCapacity'];$add($label,null,null,null);
    $tiles[array_key_last($tiles)]+=['estimate'=>$cap,'preview'=>'≈'.number_format($cap),'assumption'=>'Assumes the standard 30-round starting capacity before scaling and final additions. Heavy capacity is estimated.'];
   }elseif($label==='Magazine'&&$number!==null&&!$late&&isset($trial,$v['sharedCapacity'])){
    $cap=$v['sharedCapacity'];
    $add($label,null,null,null);
    $tiles[array_key_last($tiles)]+=['estimate'=>$cap,'preview'=>'≈'.number_format($cap),'assumption'=>'Includes the second barrel capacity points for a shared dual mode with competing magazines. The displayed capacity is estimated separately from DPS.'];
   }else $add($label,$display,$number===null?null:number_format(ceil($number)),$number);
   if($label==='Magazine'&&$number===null&&($r['model']['composition']['unresolved']??null)==='No encoded composition'&&
      !$r['model']['inventory']['unresolved']&&!$has('weapon_ai_custombase')&&!empty($v['capacityWithoutPoints'])&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&
      ($cap=$v["attribute'weapon_max_loaded_ammo'"]??null)>0&&is_finite($cap)){
    $tiles[array_key_last($tiles)]+=['estimate'=>$cap,'preview'=>'≈'.number_format($cap),'assumption'=>'Uses explicit magazine capacity and modifiers without rarity points. No composition is encoded.'];
   }
   if(!$late&&$label==='Shots to overheat'&&$number===null&&($v['heatPreview']??0)>0&&is_finite($v['heatPreview'])&&isset($trial)){
    $j=array_key_last($tiles);
    $tiles[$j]['estimate']=$v['heatPreview'];
    $tiles[$j]['preview']='≈'.number_format(ceil($v['heatPreview']));
    $tiles[$j]['assumption']='Uses the last primary heat impulse override with magazine points. Competing magazine sources may change capacity.';
   }
   $projected=$v['orderedDisplay']['accuracyProjection']??$v['trialMode']['accuracyProjection']??$v['accuracyProjection']??null;
   if(!$late&&!$has('heavy_weapon_gadget')&&empty($tiles[2]['resolved'])&&!isset($tiles[2]['estimate'])&&$projected!==null&&$projected>=0&&$projected<=100&&
      !$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved']))
    $tiles[2]=['label'=>'Accuracy','resolved'=>false,'value'=>null,'text'=>null,'full'=>null,'estimate'=>$projected,'preview'=>'≈'.Accuracy::text($projected),'assumption'=>'Uses the selected mixed mode with paired beam defaults or clamped spread. Competing modes may differ.'];
   $heavyEstimate=$v['heavyAccuracy']??$v['heavyPreview']['heavyAccuracy']??null;
   if(!$late&&$heavyEstimate!==null&&$heavyEstimate>=0&&$heavyEstimate<=100&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
     !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $tiles[2]=['label'=>'Accuracy','resolved'=>false,'value'=>null,'text'=>null,'full'=>null,'estimate'=>$heavyEstimate,'preview'=>'≈'.Accuracy::text($heavyEstimate),'assumption'=>'Uses the heavy ordnance spread and impulse stat bindings. Mode selection and omitted impulse behavior remain estimated.'];
   }
   if($has('heavy_weapon_gadget'))$add('Cooldown',isset($v['cooldown'])?number_format(floor($v['cooldown']+0.5)).'s':null);
   $reset=($v['resetRadius']??0)>0&&is_finite($v['resetRadius']);
   if($reset)$v['radiusPreview']=$v['resetRadius'];
   if(!$late&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&($v['radiusPreview']??0)>0&&is_finite($v['radiusPreview'])){
    $tiles[]=['label'=>'Damage radius','resolved'=>false,'value'=>null,'text'=>null,'full'=>null,'estimate'=>$v['radiusPreview'],
     'preview'=>'≈'.number_format(floor(f32($v['radiusPreview'])+0.5)).'cm','assumption'=>$reset?'Estimates radius from the magazine alone. Repeated barrel overrides reference an absent radius cell.':'Estimates competing barrel radii using source priority and order. Mixed radius precedence is uncertain.'];
   }
   elseif(($v['damageRadius']??0)>0)$add('Damage radius',number_format(floor(f32($v['damageRadius'])+0.5)).'cm');
   if(($v['criticalDamage']??0)!=0)$add('Critical damage',($v['criticalDamage']>0?'+':'').number_format(floor(f32($v['criticalDamage']*100)+0.5)).'%');
   $cost=$v['displayShotCost']??$v["attribute'weapon_shot_cost'"]??null;
   if($cost>1&&$v['explicitShotCost'])$add('Ammo per shot',number_format(floor($cost+0.5)).'/Shot');
   $floorTrial=$v['heavyPreview']??$v['trialMode']??null;
   if(!$late&&!empty($floorTrial['cadence']['zeroRate'])&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&!array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $assumption='Modifiers reduce the selected fire rate to zero. The DPS estimate assumes a one-shot-per-second comparison rate.';
    $idx=$has('heavy_weapon_gadget')?3:4;
    if(!$tiles[$idx]['resolved'])$tiles[$idx]+=['estimate'=>0,'preview'=>'≈0.0/s','assumption'=>$assumption];
    $n=$floorTrial['dps']['floorCycle']??null;
    if(!$tiles[0]['resolved']&&($tiles[1]['resolved']||isset($tiles[1]['estimate']))&&$n>0&&is_finite($n))
     $tiles[0]+=['estimate'=>$n,'preview'=>'≈'.number_format(floor($n+0.5)),'assumption'=>$assumption];
   }
   // Display placeholders only. Do not supply zero operands to DPS.
   if(!$late&&$has('DAD_AR')&&!$r['model']['inventory']['unresolved']&&!$r['model']['composition']['unresolved']&&
      array_filter($r['model']['parts'],fn($p)=>($p['candidates'][0]['key']??'')==='part_body')&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&
      !array_filter($r['aspects'],fn($a)=>$a['unresolved']||
       ((!empty($a['value']->usemodetag)||isset($a['value']->behavior->firerate))&&
         !preg_match('/^underbarrel_/i',$a['value']->usemodetag??'')))){
    foreach($tiles as $j=>$tile){
     $label=$tile['label'];$text=['Magazine'=>'-','Reload'=>'0.0s','Fire rate'=>'0.0/s'][$label]??null;
     if($text!==null)$tiles[$j]=['label'=>$label,'text'=>$text,'full'=>$text,'resolved'=>true,'value'=>null];
    }
   }
   if($late&&isset($v['orderedDisplay'])){
    foreach($tiles as &$tile){
     if(in_array($tile['label'],['DPS','Accuracy','Reload','Fire rate','Magazine','Shots to overheat','Damage','Critical damage','Damage radius'],true)){
      $tile['value']=$tile['text']=$tile['full']=null;
      $tile['resolved']=false;
     }
    }
    unset($tile);
   }
   if($has('Weapon_PS')&&!$r['model']['composition']['unresolved']&&
      !$r['model']['inventory']['unresolved']&&!array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&
      !array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    foreach($r['aspects'] as $a){
     $source=$a['value'];$fire=$source->behavior??null;
     if(($source->usemodetag??'')!=='barrel'||!isset($fire->damage)||!((int)($source->usemodebitmask??1)&1))continue;
     if($a['part']==='part_body'&&!isset($fire->firerate)&&!empty($fire->lightprojectile)&&isset($fire->aidamagescale)&&
       str_ends_with($fire->structtype??'',".WeaponBehaviorDef_FireProjectile'")&&empty($source->bremovefromusemodes)&&
       isset($fire->damage->attribute,$r['level'])&&(new Evaluator($r['formula'],$r['level']))->evaluate($fire->damage->attribute)===null){
      $trial=$r;$trial['heavyTrial']=true;
      $lead=clone $source;$lead->behavior=clone $fire;$lead->behavior->firerate=(object)['constant'=>'2.5'];
      $n=$mode->values($trial,$lead);
      $x=$n["attribute'weapon_damage'"]??null;$rate=$n['cadence']['rate']??null;$cycle=$n['dps']['trial']??null;
      if(($n["attribute'weapon_projectile_per_shot'"]??0)==1&&$x>0&&$rate>0&&$cycle>0){
       foreach(['Damage'=>$x,'Fire rate'=>$rate,'DPS'=>$cycle] as $label=>$estimate){
        $j=array_search($label,array_column($tiles,'label'),true);
        if($j===false||!empty($tiles[$j]['resolved'])||isset($tiles[$j]['preview'])||!is_finite($estimate))continue;
        $tiles[$j]['estimate']=$estimate;$tiles[$j]['assumption']='Assumes the leading AI projectile uses neutral damage scaling and a 2.5/s base rate before modifiers. Both fields are omitted in the installed data.';
        $tiles[$j]['preview']='≈'.($label==='Fire rate'?sprintf('%.1F/s',$estimate):number_format(floor($estimate+0.5)));
       }
      }
     }
     break;
    }
   }
   if($has('TOR_SG')&&$r['model']['composition']['unresolved']==='No encoded composition'&&!$r['model']['inventory']['unresolved']&&
      !array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1||($p['scope']==$r['type']&&stripos($p['candidates'][0]['key'],'borg_barrel')!==false))&&
      !array_filter($r['aspects'],fn($a)=>$a['unresolved'])){
    $sourceKey=static fn($e)=>preg_match('/^part_mag_(?:05_)?borg_barrel_0[12]$/i',$e['part'])&&(($e['useModeMask']??1)&1)&&
     preg_match("/^attribute'weapon_(damage|fire_rate)'$/i",$e['attribute']??'')&&isset($e['proposed']->datatable,$e['proposed']->rowname)?
       $e['proposed']->datatable.'|'.$e['proposed']->rowname:null;
    $groups=array_unique(array_filter(array_map($sourceKey,$r['inputs'])));$winner=reset($groups);
    if(count($groups)>1)foreach($r['aspects'] as $a){
     $lead=$a['value'];
     if(($lead->usemodetag??'')!=='barrel'||!isset($lead->behavior->firerate)||!((int)($lead->usemodebitmask??1)&1))continue;
     if(!empty($lead->bremovefromusemodes))break;
     $trial=$r;$trial['neutralPreview']=true;$trial['model']['composition']['unresolved']=null;
     $trial['inputs']=array_values(array_filter($r['inputs'],fn($e)=>!$sourceKey($e)||$sourceKey($e)===$winner));
     $n=$mode->values($trial,$lead);
     $x=$n["attribute'weapon_damage'"]??null;$rate=$n['cadence']['rate']??null;$cycle=$n['dps']['trial']??null;
     if(($n["attribute'weapon_projectile_per_shot'"]??0)==1&&$x>0&&$rate>0&&$cycle>0){
      foreach(['Damage'=>$x,'Fire rate'=>$rate,'DPS'=>$cycle,'Reload'=>$n['reload'][1]??null] as $label=>$estimate){
       $j=array_search($label,array_column($tiles,'label'),true);
       if($j===false||!empty($tiles[$j]['resolved'])||isset($tiles[$j]['preview'])||!($estimate>0)||!is_finite($estimate))continue;
       $tiles[$j]['estimate']=$estimate;$tiles[$j]['assumption']='No composition is encoded. Assumes neutral rarity, the first barrel and the first imported Borg magazine source for damage and cadence.';
       $tiles[$j]['preview']='≈'.($label==='Reload'?sprintf('%.1Fs',$estimate):($label==='Fire rate'?sprintf('%.1F/s',$estimate):number_format(floor($estimate+0.5))));
      }
     }
     break;
    }
   }
   $neutralLead=null;
   if($has('BOR_SM'))foreach($r['aspects'] as $a){
    $source=$a['value'];
    if(isset($source->behavior->firerate)&&((int)($source->usemodebitmask??1)&1)&&($source->usemodetag??'')==='barrel'&&!in_array($source->bremovefromusemodes??false,[true,'true'],true)){
     $neutralLead=$source;break;
    }
   }
   if(($neutralLead||$has('MAL_SM'))&&$r['model']['composition']['unresolved']==='No encoded composition'&&
      !$r['model']['inventory']['unresolved']&&!array_filter($r['model']['parts'],fn($p)=>count($p['candidates'])!==1)&&
      !array_filter($r['aspects'],fn($a)=>$a['unresolved'])&&
      ($neutralLead||count(array_filter($r['aspects'],fn($a)=>isset($a['value']->behavior->firerate)&&
        ((int)($a['value']->usemodebitmask??1)&1)&&preg_match('/^barrel(?:_\d+)?$/i',$a['value']->usemodetag??'')))===1)){
    $trial=$r;$trial['neutralPreview']=true;$trial['model']['composition']['unresolved']=null;
    $n=$mode->values($trial,$neutralLead);
    [$ml,$mv,$mt]=MagazineTile::resolve($trial,$mode,$n);
    $crit=$n['criticalDamage']??null;
    $seconds=$n['reloadContext']['loopBase']??null;
    $cycle=$n['dps']['neutralCycle']??null;
    $options=[
     'Reload'=>[$seconds,$seconds>0?sprintf('%.1Fs',$seconds):null],
     'DPS'=>[$cycle,$cycle>0?number_format(floor($cycle+0.5)):null],
     'Damage'=>[PrimaryDamage::displayValue($trial,$n),PrimaryDamage::text($trial,$n)],
     'Accuracy'=>[$n['accuracy']??null,Accuracy::text($n['accuracy']??null)],
     'Fire rate'=>[$n['cadence']['rate']??null,$n['cadence']['text']??null],
     'Magazine'=>[$ml==='Magazine'?$mv:null,$mt],
     'Critical damage'=>[$crit,($crit>0?'+':'').number_format(floor(f32($crit*100)+0.5)).'%']];
    foreach($options as $label=>[$estimate,$text]){
     if($estimate===null||!is_finite($estimate)||!$text||$text==='Unresolved'||($label==='Critical damage'&&!$estimate))continue;
     $j=array_search($label,array_column($tiles,'label'),true);
     if($j===false&&$label==='Magazine')$j=array_search('Shots to overheat',array_column($tiles,'label'),true);
     if($j===false&&$label==='Critical damage')$j=count($tiles);
     if($j===false||!empty($tiles[$j]['resolved'])||isset($tiles[$j]['preview']))continue;
     $tiles[$j]=['label'=>$label,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$estimate,
       'preview'=>'≈'.$text,'assumption'=>$neutralLead?'No composition is encoded. Assumes neutral rarity scaling, the first primary barrel and final magazine reload timing.':(in_array($label,['Reload','DPS'],true)?'Assumes neutral rarity scaling and the final magazine reload override. DPS includes reload and the selected mode timing.':'No composition is encoded. Assumes neutral rarity scaling for the single primary mode.')];
    }
   }
   if(array_intersect($chain,['BOR_HW','BOR_SG'])){
    require_once __DIR__.'/PositionPreview.php';
    foreach(PositionPreview::project($r,$rows,$mode,$mode->values($r))as $key=>$number){
     $j=array_search($key,array_column($tiles,'label'),true);
     if($j===false||$tiles[$j]['resolved']||!($number>0&&$number<99999.5)||($key==='Damage'&&isset($tiles[$j]['preview'])))continue;
     $tiles[$j]=['label'=>$key,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$number,'preview'=>'≈'.number_format(floor($number+.5)),
      'assumption'=>$has('BOR_SG')?'Uses the Relay headline formula with the selected reload and charge timing.':'Uses the selected beam and single projectile override. Only a leading composition supplies inherited damage scaling.'];
    }
   }
  }elseif($has('Shield')){
   $fields=Shield::fields($r,$trace);
   $armor=isset($fields['Armor segments'])||array_key_exists('Armor segments',$fields); foreach(($armor?['Capacity','Armor segments','Damage reduction']:['Capacity','Recharge rate','Recharge delay']) as $label){
    $n=$fields[$label]??null;
    if($n===null&&in_array($label,['Capacity','Recharge rate','Recharge delay'],true)){
     $projection??=Shield::fields($r,$unused,true);
     $v=$projection[$label]??null;
     if($v!==null){
      $text=($label==='Recharge delay'?sprintf('%.1f',$v).'s':number_format(floor($v+0.5)).($label==='Recharge rate'?'/s':''));
      $tiles[]=['label'=>$label,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$v,
       'preview'=>'≈'.$text,'assumption'=>!$armor&&$label==='Capacity'&&(new ShieldContext($r))->largeEnergyPair()?'Estimates paired Capacity and Turtle using ordered augment slots and a wrapping count. Mixed effects may differ.':($armor&&(new ShieldContext($r))->largeCapacity()?'Both augment slots exceed 128 entries. Uses secondary scaling for paired Capacity and Turtle, counting each Capacity pair once.':'Uses repeated shield augments, counting combined capacity pairs once and excluding imported recharge bonuses. Stack behavior remains uncertain.')];
      continue;
     }
    }
    if($label==='Armor segments'&&$n===null&&($estimate=(new ShieldContext($r))->projectedSegments($pairedSegments,$partialSegments))!==null){
     $tiles[]=['label'=>$label,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$estimate,
      'preview'=>'≈'.$estimate,'assumption'=>$partialSegments?'Uses the available armor base and paired segment counts. An absent override or missing composition may change the result.':($pairedSegments?'Paired segments use the primary count twice unless either augment slot exceeds 128 entries. Mixed armor body priority may differ.':'Uses the last armor body override and counts explicit segment bonuses. Mixed body priority remains uncertain.')];
     continue;
    }
    if($label==='Capacity'&&$n>=100000&&$n<10000000){$add($label,number_format(floor($n/1000+0.5)).'k',number_format(floor($n+0.5)),$n);continue;}
    if($armor&&$n!==null&&$n==0&&$label!=='Damage reduction'){$add($label,'-');continue;} $add($label,$n===null?null:($label==='Recharge delay'?sprintf('%.1f',$n).'s':number_format(floor($n+0.5)).match($label){'Recharge rate'=>'/s','Damage reduction'=>'%',default=>''}),null,in_array($label,['Capacity','Recharge rate'],true)&&$n>=1e7?$n:null);
   }
  }elseif($has('grenade_gadget')){
   foreach(['Cooldown','Grenade damage','Radius','Charges'] as $label){
    $estimate=$ui->stackEstimate($label);
    if($estimate===null)$add($label,$ui->grenadeDisplay($label),null,$ui->grenadeValue($label));
    else $tiles[]=['label'=>$label,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$estimate,
     'preview'=>'≈'.number_format(floor($estimate+0.5)).($label==='Cooldown'?'s':''),'assumption'=>$label==='Cooldown'?($ui->cooldownReason??($ui->grenadeValue($label)!==null?'Assumes a competing augment suppresses Penetrator cooldown scaling. Native selection can vary.':'Uses the last cooldown override with all supported modifiers. Mixed base priority remains uncertain.')):($label==='Charges'?'Uses the last charge override and retains each bonus. Assumes missing payload additions are inactive.':$ui->damageReason)];
   }
  }elseif($has('repair_kit')){
   $kitPreview=$ui->kitPreview($r);
   $timed=$kitPreview['timed']??null;$duration=$kitPreview['duration']??null;
   $timedRows=array_filter($rows,fn($s)=>preg_match("/^ui_stat'uistat_repkit_heal_over_time(?:_zero)?'$/i",$s['ref']));
   $timedPending=count($timedRows)===2&&!array_filter($timedRows,fn($s)=>$s['visibility']!=='unresolved')&&
     $timed>=0.5&&$timed<1e9&&$duration>=0.5&&$duration<1e5;
   foreach($rows as $row){
    if(!in_array($row['group'],["ui_stat_group'Primary'","ui_stat_group'Headline'"],true)||$row['visibility']!=='visible')continue;
    $label=match($row['ref']){
     "ui_stat'uistat_repkit_total_heal'"=>'Total healing',
     "ui_stat'uistat_repkit_initial_heal'"=>'Initial healing',
     "ui_stat'uistat_repkit_heal_over_time'","ui_stat'uistat_repkit_heal_over_time_zero'"=>'Healing over time',
     "ui_stat'uistat_repkit_cooldown'"=>'Cooldown',default=>'Additional stat'};
    $text=$row['visibility']==='visible'?($row['display']??$row['cookedText']):null;
    if($label==='Cooldown'&&$timedPending){
     $timedPending=false;
     $suffix=' over '.round($duration).'s';$amount='≈'.number_format(round($timed));
     $tiles[]=['label'=>'Healing over time','value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$timed,
      'preview'=>CardNumbers::compact($amount).$suffix,'kitFull'=>$amount.$suffix,
      'assumption'=>'Uses the direct timed healing fraction and duration. Mixed composition inheritance is uncertain.'];
    }
    $estimate=$kitPreview[$label]??null;
    if($text===null&&$estimate!==null&&is_finite($estimate)&&$estimate>=0.5){
     $full='≈'.number_format(floor($estimate+0.5)).($label==='Cooldown'?'s':'');
     $tiles[]=['label'=>$label,'value'=>null,'text'=>null,'resolved'=>false,'estimate'=>$estimate,
      'preview'=>CardNumbers::compact($full),'kitFull'=>$full,
      'assumption'=>'Uses direct Repkit modifiers. Mixed compositions may change inherited bonuses.'];
     continue;
    }
    $add($label,$text==='0'&&preg_match("/_(total_heal|initial_heal|heal_over_time_zero)\x27$/i",$row['ref'])?'-':$text);
   }
  }elseif($has('ClassMod')){
   foreach($name['skills']['bonuses']??[] as $bonus){
    $skill=$bonus['presentation']->name??null;
    $add($skill??'Skill',$skill===null?null:sprintf('%+d',$bonus['points']));
   }
  }
  foreach($tiles as &$tile){
   // Native distance and cooldown labels round to the nearest unit. Keep inspector precision.
   if($tile['resolved']&&in_array($tile['label'],['Radius','Damage radius','Cooldown'],true)&&
      preg_match('/^([0-9,]+) ?(cm|s)$/D',$tile['text'],$match)){
    $amount=(float)str_replace(',','',$match[1]);
    if($amount>=100000&&$amount<=9007199254740991){
     $million=$amount>=10000000;
     $tile['text']=number_format(floor($amount/($million?1000000:1000)+0.5)).($million?'M':'k').$match[2];
    }
   }
   $tile['resolution']=$tile['resolved']?'resolved':'unresolved';
   if(isset($tile['preview'])){
    $tile['resolution']=str_starts_with($tile['preview'],'≈')?'estimated':'partial';
    if($tile['resolution']==='estimated')$tile['assumption']??='Assumes the selected mode and zero reload.';
    $tile['full']=$tile['kitFull']??$tile['preview'];unset($tile['kitFull']);
   }
  }
  unset($tile);
  if(isset($v['dps'])&&$tiles[0]['label']==='DPS'){
   $shots=$v['trialCycle']['shots']??$v['dps']['shots']??null;
   if($shots>0)$tiles[0]['cycleShots']=$shots;
  }
  if(!empty($repeatB)&&empty($r['firstB'])){
   $r['firstB']=true;
   $probe=self::build($i,$r,$ui,$rows,$name);
   foreach($tiles as $idx=>$old){
    $new=$probe[$idx]??[];
    if(in_array($old['label'],['Damage','Fire rate'],true)&&($new['label']??null)===$old['label']&&
       ($new['resolution']??null)===($old['resolution']??null)&&$old['resolved']===$new['resolved']&&
       ($old['label']!=='Damage'||(str_ends_with($old['full'],'× 5')&&str_ends_with($new['full'],'× 5'))))$tiles[$idx]=$new;
   }
   [$time,$charge]=$cycleB??[null,null];
   $p=array_column($tiles,null,'label');$shots=$p['Magazine']['value']??null;$rate=$p['Fire rate']['value']??null;
   if(isset($shortD[0])&&$shortD[0]>0&&$shortD[1]!==null&&$shortD[1]==0&&$shots==50&&$rate>0&&
      ($p['Reload']['value']??null)===$shortD[0]&&$tiles[1]===$probe[1]&&$rate===(array_column($probe,null,'label')['Fire rate']['value']??null)&&
      ($p['Damage']['estimate']??0)>0&&str_ends_with($p['Damage']['full'],'× 5')&&$tiles[0]['label']==='DPS'&&$tiles[0]['resolution']==='estimated'){
    $x=$p['Damage']['estimate']*5*$shots/($shots/$rate+$shortD[0]);
    if($x>0&&$x<99999.5){
     $tiles[0]['estimate']=$x;$tiles[0]['preview']=$tiles[0]['full']='≈'.number_format(round($x));
     $tiles[0]['assumption']='Assumes one displayed round per shot and the final reload override.';
    }
   }
   if($time>0&&$tiles[1]===$probe[1]&&($p['Fire rate']['value']??null)===(array_column($probe,null,'label')['Fire rate']['value']??null)&&$time<0.05&&$shots>0&&$rate>0&&$charge!==null&&$charge==0&&
      isset($p['Reload']['value'])&&$p['Reload']['value']==0&&($p['Damage']['estimate']??0)>0&&
      str_ends_with($p['Damage']['full'],'× 5')&&$tiles[0]['label']==='DPS'&&$tiles[0]['resolution']==='estimated'){
    $x=$p['Damage']['estimate']*5*$shots/($shots/$rate+$time);
    if($x>=99999.5 && $x<999999.5 && ($r['level']??71)<=70 && $shots>1000){
     $tiles[0]['estimate']=$x;
     $tiles[0]['preview']='≈'.number_format(round(round($x)/1000)).'k';
     $tiles[0]['full']='≈'.number_format(round($x));
     $tiles[0]['assumption']='Assumes the selected firing mode and split reload scaling before rounding.';
    }elseif($x>0&&$x<99999.5){
     $tiles[0]['estimate']=$x;$tiles[0]['preview']=$tiles[0]['full']='≈'.number_format(floor($x+.5));
     $tiles[0]['assumption']='Assumes the selected firing mode and split reload scaling before rounding.';
    }
   }
  }
  return $tiles;
 }
}


