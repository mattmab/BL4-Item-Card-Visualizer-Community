<?php
declare(strict_types=1);
final class PrimaryMode {
 private const PRIORITY=['Default'=>0,'Low'=>1,'Medium'=>2,'High'=>3,'Ultra'=>4,'Legendary'=>5];
 private TertiaryStats $tertiary;
 private HeavyCooldown $cooldown;
 private Dps $dps; private Cadence $cadence; private Accuracy $accuracy; private Reload $reload; private PrimaryDamage $damage; private object $barrel; private Magazine $magazine;
 function __construct(PDO $db){require_once __DIR__.'/TertiaryStats.php';$this->tertiary=new TertiaryStats($db);require_once __DIR__.'/HeavyCooldown.php';$this->cooldown=new HeavyCooldown($db);
  require_once __DIR__."/Dps.php";$this->dps=new Dps($db);require_once __DIR__."/Cadence.php";$this->cadence=new Cadence($db);require_once __DIR__."/Accuracy.php";$this->accuracy=new Accuracy($db);require_once __DIR__."/Reload.php";$this->reload=new Reload($db);require_once __DIR__."/Magazine.php";require_once __DIR__."/PrimaryDamage.php";$this->damage=new PrimaryDamage($db);$this->magazine=new Magazine($db);$this->barrel=json_decode($db->query("SELECT payload FROM struct_defaults WHERE name='Struct_Weapon_Barrel_Init'")->fetchColumn());
 }
 public function singlePrimary(array $aspects):bool{return count($this->select($aspects)[0])===1;}
 public function alternateElementDamage(array $r,object $selected,array $effects):?float{
  return $this->damage->resolve($r,$selected,$effects,alternateProjection:true);
 }
 public function elementContext(array $r):array{
  [$modes,$count]=$this->select($r['aspects']);
  $mode=count($modes)===1?$modes[0]:null;$part=null;
  if($mode)foreach($r['aspects'] as $a)if($a['value']===$mode){$part=$a['part'];break;}
  return [$mode,$part,$count];
 }
 private function select(array $aspects):array{
  $best=-1;$candidates=$parts=[];$modes=[];$count=0;$unique=[];
  foreach($aspects as $a){
   $v=$a['value'];
   if(!((int)($v->usemodebitmask??1)&1)||in_array($v->bremovefromusemodes??false,[true,'true'],true)||
     !preg_match('/^barrel(?:_\d+)?$/i',$v->usemodetag??'')||empty($v->behavior->firerate))continue;
   $candidates[]=$a;$count++;$unique[json_encode($v->behavior)]=true;$priority=self::PRIORITY[$v->selectionpriority??'Default']??null;
   if($priority===null)return [[],0,0,null,[]];
   if($priority>$best){$best=$priority;$modes=[];}
   if($priority===$best){
    $id=json_encode([$v->usemodetag,$v->behavior]);
    $modes[$id]=$v;$parts[$id]=strtolower($a['part']);
   }
  }
  $first=$candidates[0]??null;$ordered=null;
  if(count($modes)>1&&$best===0&&$first['value']->usemodetag==='barrel'&&count(array_unique($parts))===count($modes)){
   $seen=0;$ok=true;
   foreach($candidates as $a){
    if(!preg_match('/^part_barrel_/i',$a['part'])||$a['value']->behavior->structtype!=="Asset'/Script/OakGame.WeaponBehaviorDef_FireProjectile'")$ok=false;
    if(!strcasecmp($a['part'],$first['part']))$seen++;
   }
   if($ok&&$seen===1&&in_array(strtolower($first['part']),$parts,true))$ordered=$first;
  }
  return [array_values($modes),$count,count($unique),$ordered,$candidates];
 }
 public static function operand(array $r,?float $default=null):?float{
  if($r['cookedValue']!==null)return $r['cookedValue'];
  if($r['baseCandidate']!==null){
   $s=$r['postScale']??1;
   return is_numeric($s)?$r['baseCandidate']*(float)$s:null;
  }
  return $r['tableCell']==='absent'?$default:null;
 }
 private static function apply(?float $base,array $effects,bool $cost):?float{
  if($base===null)return null;$add=0.0;$scales=[];
  foreach($effects as $e){
   if($cost&&$e['operation']==='OverrideBaseValue')continue;
   if($e['operation']==='PreAdd'){
    $x=self::operand($e,$cost?0:null);if($x===null)return null;$add+=$x;
   }elseif($e['operation']==='ScaleMultiply'){
    $x=self::operand($e,1);if($x===null)return null;$scales[]=$x;
   }else return null;
  }
  $result=$base+$add;foreach($scales as $v)$result*=$v;
  return is_finite($result)?$result:null;
 }
 private static function scalar(mixed $v):?float{return is_string($v)&&is_numeric($v)&&is_finite((float)$v)?(float)$v:null;}
 private function cost(array $modes,array $rows,Formula $f,bool &$explicit):?float{
  $overrides=[];$costs=[];
  foreach($rows as $r)if($r['operation']==='OverrideBaseValue'&&$r['tableCell']!=='absent'){
   $v=self::operand($r);if(!in_array($v,$overrides,true))$overrides[]=$v;
  }
  foreach($modes as $b)if(property_exists($b,'shotammocost')){
   $x=$b->shotammocost;$v=self::scalar(isset($x->datatablevalue)?$f->lookup($x->datatablevalue)->value??null:$x);
   if(!in_array($v,$costs,true))$costs[]=$v;
  }
  $explicit=count($overrides)===1||count($costs)===1;
  $base=count($overrides)===1?$overrides[0]:(!$overrides&&count($costs)<=1?($costs?$costs[0]:1):null);
  return self::apply($base,$rows,true);
 }
 private function projectiles(object $b,int $count,array $rows,Formula $f,bool $heavy,bool $projection=false):?float{
  $o=$b->projectilespershot??null;$a=$o->datatablevalue??null;$base=null;
  if($a&&(!empty($a->rowname)||!empty($a->columnname)||!isset($o->constant))){
   $cell=$f->lookup($a);$base=self::scalar($cell->value??null);
   $s=$this->barrel;
   if($cell->status==='absent'&&strcasecmp($cell->rowStruct??'',"asset'".$s->package.'.'.$s->struct."'")===0)
    foreach($s->fields as $field)if(preg_match('/^projectilespershot_value_/i',$field->name)){$base=$field->default??null;break;}
  }elseif($o)$base=self::scalar($o->constant??null);
  else{
   $type=$b->structtype??'';
   $order=$heavy&&(!$rows||(preg_match("/^attribute'tor_hw_barrel_/i",$b->damage->attribute??'')&&
    !array_filter($rows,fn($e)=>$e['operation']!=='PreAdd'||$e['cookedValue']!=1)))&&str_ends_with($type,".WeaponBehaviorDef_OrderFireProjectile'")&&($b->automaticburstcount??null)==1&&
    ((isset($b->loadedshotsadditionalprojectiles->constant)&&$b->loadedshotsadditionalprojectiles->constant==0)||
    (!isset($b->loadedshotsadditionalprojectiles)&&in_array($b->bburstcountoverridesadditionalprojectiles??null,[false,'false'],true)));
   if(($count===1&&!$rows&&str_ends_with($type,".WeaponBehaviorDef_FireBeam'")&&!empty($b->lightbeam))||
    (!empty($b->lightprojectile)&&($order||($projection&&str_ends_with($type,".WeaponBehaviorDef_OrderFireProjectile'"))||str_ends_with($type,".WeaponBehaviorDef_FireProjectile'"))))$base=1;
  }
  return self::apply($base,$rows,false);
 }
 function namingVariants(array $r):array{
  [$selected]=$this->select($r['aspects']);
  if(count($selected)<2)return [];
  $effects=[];$out=[];
  foreach($r['inputs'] as $row)if(($row['useModeMask']??1)&1)$effects[strtolower($row['attribute']??'')][]=$row;
  foreach($selected as $v){
   $id=json_encode([$v->usemodetag,$v->behavior]);
   $out[$id]=['Damage'=>$this->damage->resolve($r,$v,$effects),'FireRate'=>$this->cadence->values($r,$effects,[$v->behavior],null)['rate']];
  }
  return $out;
 }
 function values(array $r,?object $projection=null):array{
  $keys=array_map('strtolower',array_column($r['model']['inventory']['chain'],'key'));
  if(!in_array('weapon',$keys,true))return [];
  [$selected,$count,$unique,$ordered,$leaders]=$this->select($r['aspects']);
  // A local Borg comparison group retains repeats of the winning source.
  $borg=[];$firstLocal=null;
  foreach($r['model']['parts'] as $part)if(count($part['candidates'])===1){
   $key=strtolower($part['candidates'][0]['key']);
   if(preg_match('/^part_mag_(?:05_)?borg_(?:barrel_0[12]|clarity)$/',$key)){
    $borg[$key]??=0;
    if($part['scope']==$r['type']){$firstLocal??=$key;$borg[$key]++;}
   }
  }
  // The first local ordinary group owns the comparison, even when the other repeats.
  if(!empty($r['firstB'])&&count($borg)===2){
   $winner=array_key_first($borg);
   $r['inputs']=array_filter($r['inputs'],static fn($q)=>!isset($borg[strtolower($q['part'])])||strtolower($q['part'])===$winner);
  }elseif(count($borg)===2&&min($borg)>0&&isset($borg['part_mag_borg_barrel_01'],$borg['part_mag_borg_barrel_02'])){
   $r['inputs']=array_filter($r['inputs'],static fn($q)=>!isset($borg[strtolower($q['part'])])||strtolower($q['part'])===$firstLocal);
  }elseif(count($borg)===2&&max($borg)>0&&(min($borg)===0||isset($borg['part_mag_05_borg_clarity']))){
   arsort($borg);$winner=array_key_first($borg);
   if(min($borg)===max($borg)&&$winner==='part_mag_05_borg_clarity')$winner=array_key_last($borg);
   $r['inputs']=array_filter($r['inputs'],static fn($q)=>!isset($borg[strtolower($q['part'])])||strtolower($q['part'])===$winner);
  }
  if($projection){$selected=[$projection];$ordered=null;}
  $modes=array_column($selected,"behavior");$effects=[];
  foreach($r['inputs'] as $row)if(($row['useModeMask']??1)&1)$effects[strtolower($row['attribute']??'')][]=$row;
  // Exclude imported equip bonuses only from the local comparison inputs.
  foreach($effects as $key=>$group){
   $effects[$key]=array_values(array_filter($group,fn($e)=>!preg_match("/^attribute'classmod_stat_(?:fire_rate|reload_speed|crit_damage)'$/i",$e['sourceAttribute']??'')));
   if(!$effects[$key])unset($effects[$key]);
  }
  // First competing Maliwan SR magazine barrel family wins. Preserve repeats.
  $family=static fn($e)=>$e['operation']==='ScaleMultiply'&&str_starts_with($e['part']??'','part_mag_05_borg_barrel_')&&
    preg_match('/^MAL_Mag_05_B0[12]$/D',$e['proposed']->rowname??'')?$e['proposed']->rowname:null;
  $lead=null;$sharedMag=false;
  foreach($effects["attribute'weapon_fire_rate'"]??[] as $e){
   $lead??=$family($e);
   if(in_array($e['part']??'',['part_underbarrel_03_rocketpod','part_underbarrel_01_singularity'],true)&&
      ($e['proposed']->rowname??'')==='DAD_Mag_01')$sharedMag=true;
  }
  if($lead)foreach(["attribute'weapon_damage'","attribute'weapon_fire_rate'"] as $key){
   $skip=$sharedMag;
   $effects[$key]=array_values(array_filter($effects[$key]??[],static function($e)use($family,$lead,&$skip){
    if(!($row=$family($e)))return true;
    if($row!==$lead)return false;
    if(!$skip)return true;
    $skip=false;return false;
   }));
  }
  $cost="attribute'weapon_shot_cost'";$projectiles="attribute'weapon_projectile_per_shot'";
  // Turret effects remain inspectable but do not add player projectiles.
  if(isset($effects[$projectiles])&&!in_array('heavy_weapon_gadget',$keys,true))
   $effects[$projectiles]=array_values(array_filter($effects[$projectiles],fn($e)=>empty($e['turretProjectile'])));
  $b=count($modes)===1?$modes[0]:null;
  $one=$b&&str_ends_with($b->structtype??"", ".WeaponBehaviorDef_OrderFireProjectile\x27")&&!empty($b->lightprojectile)&&empty($b->projectilespershot)&&empty($effects[$projectiles])&&array_intersect($keys,["weapon_sg","weapon_ar","weapon_sr","weapon_ps","weapon_sm"]);
  $extra=["attribute\x27weapon_damage\x27"=>$b?$this->damage->resolve($r,$selected[0],$effects,$projection!==null,$mixedPoints):null,"mixedDamagePoints"=>$mixedPoints??false,"orderSingleDisplay"=>$one,"ambiguousProjectileEffects"=>$unique>1&&!empty($effects[$projectiles])];
  $op=$b->projectilespershot??null;$address=$op->datatablevalue??null;
  if($b&&empty($effects[$projectiles])&&empty($op->attribute)&&!isset($op->constant)&&empty($address->rowname)&&
     preg_match("/^gbx_ue_data_table'Unique_[a-z]{2}_Barrel_Init'$/i",$address->datatable??'')&&
     preg_match('/^ProjectilesPerShot_Value_/i',$address->columnname??'')&&str_ends_with($b->structtype??'',".WeaponBehaviorDef_FireProjectile'")&&
     preg_match("/^light_projectile'Weapon_/i",$b->lightprojectile??''))
   foreach($this->barrel->fields??[] as $field)if(!strcasecmp($field->name,$address->columnname)&&($field->default??null)==1)$extra['defaultPellet']=true;
  $extra['cadence']=$this->cadence->values($r,$effects,$modes,$ordered);
  // Only use a tied source for spread/impulse, never for damage, title or DPS.
  // Repeated copies keep their modifiers. Only project the first source
  // when all candidates share the ordinary projectile behavior family.
  $spreadSource=$rateSource=null;
  if(!$projection&&!$b&&count($selected)>1&&!$ordered&&empty($r['model']['composition']['unresolved'])){

   $first=$leaders[0]??null;
   if($first&&!array_filter($leaders,fn($a)=>($a['value']->selectionpriority??'Default')!=='Default'||
      !preg_match('/^part_(?:unique_)?barrel_/i',$a['part'])||
      !str_ends_with($a['value']->behavior->structtype??'',".WeaponBehaviorDef_FireProjectile'"))){
    $copies=array_filter($leaders,fn($a)=>!strcasecmp($a['part'],$first['part']));
    if(count($copies)===1&&!in_array('heavy_weapon_gadget',$keys,true))$spreadSource=$first['value'];
    // Repeated cross-family leaders have counterexamples in the archived order controls.
    $rateRef=strtolower($first['value']->behavior->damage->attribute??'');
    $localRate=preg_match("/^attribute'[a-z0-9]+_(ar|ps|sg|sm|sr|hw)_/",$rateRef,$rateFamily)
       &&in_array($rateFamily[1]==='hw'?'heavy_weapon_gadget':'weapon_'.$rateFamily[1],$keys,true);
    if(($first['value']->usemodetag==='barrel'||($localRate&&!($rateFamily[1]==='sr'&&$first['value']->usemodetag==='barrel_02')&&preg_match('/^barrel_[0-9]+$/i',$first['value']->usemodetag)))&&(count($copies)===1||$localRate))$rateSource=$first;
   }
  }
  if($rateSource&&$extra['cadence']['rate']===null)
   $extra['cadence']=$this->cadence->values($r,$effects,$modes,$rateSource);
  $accuracyMode=$b?$selected[0]:null;
  if(!$accuracyMode&&$ordered&&empty($r['model']['composition']['unresolved'])){
   $candidate=$ordered['value'];
   $ref=strtolower($candidate->behavior->damage->attribute??'');
   if(preg_match("/^attribute'[a-z0-9]+_(ar|ps|sg|sm|sr)_/",$ref,$family)
      &&in_array('weapon_'.$family[1],$keys,true))
    $accuracyMode=$candidate;
  }
  // Spread and impulse read the selected projectile even across inventory families.
  $spreadMode=$accuracyMode??$spreadSource??(empty($r['model']['composition']['unresolved'])?($ordered['value']??null):null);
  // An unnumbered cross-family leader can compete with a numbered mode
  // that supplies its own stat-point context. Neither projection is reliable.
  if(!$accuracyMode&&$ordered&&$spreadMode)
   foreach($selected as $peer)if(StatPoints::sniperFactor($r,$peer)!==1.0){
    $spreadMode=null;
    break;
   }
  $unchanged=false;
  $extra['accuracy']=$this->accuracy->value($r,$effects,$spreadMode,$count,$unchanged);
  if(in_array('heavy_weapon_gadget',$keys,true)){
   $dummy=false;$extra['heavyAccuracy']=$this->accuracy->value($r,$effects,$spreadMode,$count,$dummy,true);
  }
  if($extra['accuracy']===null&&!in_array('heavy_weapon_gadget',$keys,true))
   $extra['accuracyProjection']=$this->accuracy->value($r,$effects,$spreadMode,$count,project:true);
  if($projection)$extra['unchangedAccuracyInputs']=$unchanged;
  $context=[];$extra['reload']=$this->reload->values($r,$effects,$b,$context);
  $explicit=false;
  $values=[$cost=>$this->cost($modes,$effects[$cost]??[],$r['formula'],$explicit),
   $projectiles=>count($modes)===1?$this->projectiles($modes[0],$count,$effects[$projectiles]??[],$r['formula'],in_array('heavy_weapon_gadget',$keys,true),$projection!==null):null]+$this->magazine->values($r,$effects,in_array("heavy_weapon_gadget",$keys,true))+$extra;
  if(in_array('heavy_weapon_gadget',$keys,true))$values['cooldown']=$this->cooldown->value($r,$effects["attribute'gadget_cooldown'"]??[]);
  // Display-only projection. No inference about cycle, element or active mode.
  // Low-priority mode-specific magazine overrides vary by composition.
  if(!$b&&$accuracyMode&&empty($effects[$projectiles])&&
     !array_filter($r['aspects'],fn($a)=>strcasecmp($a['value']->comparisiontag??'','BorgMagAttrMode01')===0)){
   $values['orderedDisplay']=[
    "attribute'weapon_damage'"=>$this->damage->resolve($r,$accuracyMode,$effects,true),
    $projectiles=>$this->projectiles($accuracyMode->behavior,$count,[],$r['formula'],false)];
  }
  // Two default, unnumbered projectile sources with a unique first source.
  // Keep the cross-family projection isolated from accuracy, naming and DPS.
  if(!$b&&!$accuracyMode&&$ordered&&$spreadMode&&count($selected)===2&&
     !in_array('heavy_weapon_gadget',$keys,true)&&empty($effects[$projectiles])&&
     !array_filter($selected,fn($s)=>$s->usemodetag!=='barrel')&&
     !array_filter($r['aspects'],fn($a)=>strcasecmp($a['value']->comparisiontag??'','BorgMagAttrMode01')===0)){
   $values['crossDamage']=[
    "attribute'weapon_damage'"=>$this->damage->resolve($r,$spreadMode,$effects,true),
    $projectiles=>$this->projectiles($spreadMode->behavior,$count,[],$r['formula'],false)];
  }
  if(!$projection&&!$b&&$ordered&&$spreadMode&&!isset($values['orderedDisplay'])&&
     !in_array('heavy_weapon_gadget',$keys,true)&&!array_filter($selected,fn($s)=>$s->usemodetag!=='barrel')){
   $trial=$this->values($r,$spreadMode);
   $values['trialMode']=$trial;
  }
  // Keep the numbered leader projection out of authoritative damage and cycle inputs.
  if(!$projection&&!$b&&$spreadSource&&!empty($localRate)&&
     preg_match('/^barrel_[0-9]+$/i',$spreadSource->usemodetag))
   $values['trialMode']=$this->values($r,$spreadSource);
  // Estimate only. Keep all modifier sources and project the first tied behavior.
  if(!$projection&&!$b&&!isset($values['orderedDisplay'])&&!isset($values['trialMode'])&&
     (count($selected)!==2||!empty($ordered)||!empty($localRate)||count($copies??[])===1)&&
     count($selected)>1&&!in_array('heavy_weapon_gadget',$keys,true)&&
     !array_filter($leaders,fn($a)=>($a['value']->selectionpriority??'Default')!=='Default'||
      !preg_match('/^part_(?:unique_)?barrel_/i',$a['part'])||
      !str_ends_with($a['value']->behavior->structtype??'',".WeaponBehaviorDef_FireProjectile'")))
   $values['trialMode']=$this->values($r,$leaders[0]['value']);
  if(!$projection&&!$b&&count($selected)>1&&!isset($values['orderedDisplay'])&&!in_array('heavy_weapon_gadget',$keys,true)&&
     $selected[0]->usemodetag==='barrel'){
   $head=$selected[0];$ref=$head->behavior->damage->attribute??null;
   $common=$ref&&!array_filter($selected,fn($v)=>($v->selectionpriority??null)!=='Low'||($v->behavior->damage->attribute??null)!==$ref);
   $part=$leaders[0]['part'];
   $body=preg_match('/^part_body_/i',$part)&&preg_match("/^attribute'(?:turret|orderdrone)_/i",$ref??'');
   $repeat=count($selected)===2&&count(array_filter($leaders,fn($a)=>$a['part']===$part))>1&&
     !array_filter($leaders,fn($a)=>$a['part']!==$part&&strcasecmp($a['part'],'part_barrel_02_rowan'));
   if($common||(($body||$repeat)&&json_encode($leaders[0]['value']->behavior)===json_encode($head->behavior)))
    $values['trialMode']=$this->values($r,$head);
  }
  // Single Order leader with ordinary projectile followers, estimates only.
  if(!$projection&&!$b&&count($selected)>1&&!in_array('heavy_weapon_gadget',$keys,true)&&
     ($leaders[0]['value']->usemodetag??null)==='barrel'){
   $orderLead=true;
   foreach($leaders as $i=>$entry){
    $source=$entry['value'];
    if(($source->selectionpriority??'Default')!=='Default'||!preg_match('/^part_(?:unique_)?barrel_/i',$entry['part'])||
       !str_ends_with($source->behavior->structtype??'',$i===0?".WeaponBehaviorDef_OrderFireProjectile'":".WeaponBehaviorDef_FireProjectile'")){
      $orderLead=false;break;
    }
   }
   if($orderLead)$values['trialMode']=$this->values($r,$leaders[0]['value']);
  }
  // Project first highest-priority mode without dropping repeated modifiers.
  if(!$projection&&!$b&&!isset($values['trialMode'])&&count($selected)>1&&
     !in_array('heavy_weapon_gadget',$keys,true)&&
     !array_filter($selected,fn($v)=>!preg_match("/_(?:FireBeam|(?:Order)?FireProjectile)'$/",$v->behavior->structtype??''))){
   $head=$selected[0];$group=[];
   foreach($leaders as $entry)if(($entry['value']->selectionpriority??'Default')===($head->selectionpriority??'Default'))
    $group[]=$entry['part'];
   $counts=array_count_values($group);
   $balanced=count($counts)===2&&min($counts)===max($counts);
   if(preg_match('/^part_body(?:_DigiShotgun)?$/i',$group[0])||
      (preg_match('/^part_(?:unique_)?barrel_/i',$group[0])&&($balanced||
       str_ends_with($head->behavior->structtype,"_OrderFireProjectile'")||
       array_filter($selected,fn($v)=>str_ends_with($v->behavior->structtype,"_FireBeam'")))))
    $values['trialMode']=$this->values($r,$head);
  }
  // Repetition affects modifiers independently of estimated source order.
  if(!$projection&&!$b&&!isset($values['trialMode'])&&count($selected)>1&&
     !in_array('heavy_weapon_gadget',$keys,true)&&preg_match('/^barrel(?:_\d+)?$/',$leaders[0]['value']->usemodetag??'')&&
     !array_filter($leaders,fn($a)=>($a['value']->selectionpriority??'Default')!=='Default'||
       !preg_match('/^part_(?:unique_)?barrel_/i',$a['part'])||
       !preg_match("/\.WeaponBehaviorDef_(?:Order)?FireProjectile'$/",$a['value']->behavior->structtype??''))){
   $counts=array_count_values(array_column($leaders,'part'));$lead=$leaders[0]['part'];
   $majority=max($counts)*2>count($leaders)?array_search(max($counts),$counts,true):null;
   if($lead===end($leaders)['part']||($counts[$lead]===1&&(!$majority||strtolower($majority)==='part_barrel_02_rowan'))||(count($counts)>2&&$counts[$lead]===max($counts)))
    $values['trialMode']=$this->values($r,$leaders[0]['value']);
  }
  if(!$projection&&!$b&&count($selected)>1&&in_array('heavy_weapon_gadget',$keys,true)&&
     (str_ends_with($selected[0]->behavior->structtype??'',".WeaponBehaviorDef_FireProjectile'")||
      (str_ends_with($selected[0]->behavior->structtype??'',".WeaponBehaviorDef_OrderFireProjectile'")&&
       preg_match("/^light_projectile'weapon_/i",$selected[0]->behavior->lightprojectile??'')&&
       ($selected[0]->behavior->automaticburstcount??null)==1&&!isset($selected[0]->behavior->loadedshotsadditionalprojectiles))))
  {
   $trial=$r;$trial['heavyTrial']=true;$fire=$selected[0]->behavior;
   // Only the tied heavy preview can use agreement with an implicit single projectile.
   if(!isset($fire->projectilespershot)&&!empty($fire->lightprojectile)&&
      str_ends_with($fire->structtype??'',".WeaponBehaviorDef_FireProjectile'")&&!empty($effects[$projectiles])&&
      !array_filter($effects[$projectiles],fn($e)=>$e['operation']!=='OverrideBaseValue'||($e['cookedValue']??null)!=1))
    $trial['inputs']=array_values(array_filter($r['inputs'],fn($e)=>strtolower($e['attribute']??'')!==$projectiles||!(($e['useModeMask']??3)&1)));
   $values['heavyPreview']=$this->values($trial,$selected[0]);
   if($r['level']!==null&&isset($fire->damage->attribute,$values['heavyPreview']["attribute'weapon_damage'"])&&
      (new Evaluator($r['formula'],$r['level']))->evaluate($fire->damage->attribute)===null)
    $values['heavyPreview']['neutralAiScale']=true;
  }
  $values['previewAccuracyAllowed']=!empty($values['heavyPreview']['unchangedAccuracyInputs'])||($selected[0]->usemodetag??null)==='barrel_02'||array_filter($leaders,fn($a)=>$a['value']===$selected[0]&&str_starts_with(strtolower($a['part']),'part_body'));
  // A single firing behavior can inherit cost one and scale it above one.
  $shotRows=$effects[$cost]??[];
  $scaledDefault=$projection===null&&count($modes)===1&&!property_exists($modes[0],'shotammocost')&&
   $values[$cost]>1&&$values[$cost]<=2147483647&&floor($values[$cost])===$values[$cost]&&
   $shotRows&&!array_filter($shotRows,fn($e)=>$e['operation']!=='ScaleMultiply'||!is_finite($e['cookedValue']??NAN));
  $values['explicitShotCost']=$explicit||$scaledDefault;
  // A tied display winner need not own the entire firing cycle.
  if(count($modes)>1&&!in_array('heavy_weapon_gadget',$keys,true)&&
     !array_filter($modes,fn($m)=>property_exists($m,'shotammocost')&&!is_numeric((string)(is_scalar($m->shotammocost)?$m->shotammocost:'')))&&
     !array_filter($shotRows,fn($e)=>$e['operation']!=='ScaleMultiply'||!is_finite($e['cookedValue']??NAN))){
    $shown=$this->cost([$modes[0]],$shotRows,$r['formula'],$explicit);
    if($shown>=1&&$shown<=2147483647&&floor($shown)===$shown){
      $values['displayShotCost']=$shown;
      $values['explicitShotCost']=true;
    }
  }
  $values+=$this->tertiary->values($r,$effects);
  // Compare reload uses the whole single-load cycle, after scaling the base time.
  $operands=static function($name)use($effects){
   return array_column($effects["attribute'weapon_".$name."'"]??[],'cookedValue');
  };
  $loads=$operands('is_single_load');
  $feed=$operands('part_reload_value');
  $barrel=array_unique($operands('part_barrel_value'));
  $loops=array_unique($operands('single_load_reload_loop_percent'));
  $capacity=$values["attribute'weapon_max_loaded_ammo'"]??null;
  if($b&&!empty($context['loopBase'])&&end($feed)==2&&$loads&&min($loads)==1&&max($loads)==1&&
     count($barrel)===1&&count($loops)===1&&reset($loops)>0&&$capacity>0&&empty($context['removed'])){
   $params=["attribute'weapon_reload_time'"=>$context['loopBase'],"attribute'weapon_single_load_reload_loop_percent'"=>reset($loops),
    "attribute'weapon_max_loaded_ammo'"=>$capacity,"attribute'weapon_compare_feed_increment'"=>reset($barrel)==2?2:1];
   $loop=Expression::run($r['formula']->resolver("attribute'weapon_reload_time_single_load'")->expression??null,
      fn($key)=>$params[strtolower($key)]??null,fn($addr)=>null);
   if($loop>0&&is_finite($loop))$values['reload']=[$loop,$loop];
  }
  if(in_array('weapon_sg',$keys,true)&&!empty($context['mixedLoopBase'])&&empty($context['removed'])&&
    $loads&&min($loads)==1&&max($loads)==1&&count($barrel)===2&&in_array(1,$barrel)&&in_array(2,$barrel)&&
    count($loops)===1&&reset($loops)>0&&$capacity>0&&($values['reload'][1]??null)===0.0){
   $params=["attribute'weapon_reload_time'"=>$context['mixedLoopBase'],"attribute'weapon_single_load_reload_loop_percent'"=>reset($loops),
    "attribute'weapon_max_loaded_ammo'"=>$capacity,"attribute'weapon_compare_feed_increment'"=>1];
   $loop=Expression::run($r['formula']->resolver("attribute'weapon_reload_time_single_load'")->expression??null,
      fn($key)=>$params[strtolower($key)]??null,fn($addr)=>null);
   if($loop>0&&is_finite($loop))$context['mixedLoop']=$context['splitPreview']=$loop;
  }
  $values['reloadContext']=$context;
  // A projected mode cannot establish the complete cycle for a zero-factor tie.
  if($projection)$context['projected']=true;
  if($projection&&count($leaders)>1&&!strcasecmp($b->damage->attribute??'',"attribute'orderdrone_damage_formula'")&&
     !array_filter(array_slice($leaders,1),fn($a)=>!preg_match('/^part_barrel_/i',$a['part'])||($a['value']->behavior->shotammocost??1)!=1))
   $context['droneDefault']=true;
  $values['ambiguousRepeatedSource']=$count>1&&count($selected)===1&&!$projection&&!empty($effects[$projectiles]);
  $values['dps']=$this->dps->evaluate($r,$values,$effects,$b?$selected[0]:null,$count,$keys,$context);
  if(isset($values['orderedDisplay'])&&!in_array('heavy_weapon_gadget',$keys,true)){
   // Run the whole cycle with one mode, preserving all modifier inputs.
   $cycle=$this->values($r,$accuracyMode)['dps'];
   $values['trialCycle']=$cycle;
   $n=$cycle['value'];
   if($n!==null&&($n<100000||$n>=1000000||fmod($n,1000)<500))$values['displayCycle']=$cycle;
  }
  // The primary elemental banner only needs the tied Order projectile's hit.
  if(!$projection&&!$b&&count($selected)>1&&in_array('heavy_weapon_gadget',$keys,true)&&
     !isset($values['heavyPreview'])&&($selected[0]->usemodetag??null)==='barrel'&&
     str_ends_with($selected[0]->behavior->structtype??'',".WeaponBehaviorDef_OrderFireProjectile'")&&
     isset($selected[0]->behavior->damage->attribute)){
   $hit=$this->damage->resolve($r,$selected[0],$effects,true);
   if($hit!==null)$values['heavyElementHit']=$hit;
  }
  return $values;
 }
}
