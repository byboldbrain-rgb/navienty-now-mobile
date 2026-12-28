const {withXcodeProject}=require('expo/config-plugins');
const fs=require('node:fs');
const path=require('node:path');
const name='NavientyPushImage';
function addExtension(project, root, config) {
  const bundleIdentifier=config.ios.bundleIdentifier+'.'+name;
  const dir=path.join(root,name);
  fs.mkdirSync(dir,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'NotificationService.swift'),path.join(dir,'NotificationService.swift'));
  fs.writeFileSync(path.join(dir,name+'-Info.plist'),`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleDisplayName</key><string>Navienty Now</string>
<key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
<key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
<key>CFBundleName</key><string>$(PRODUCT_NAME)</string>
<key>CFBundlePackageType</key><string>XPC!</string>
<key>CFBundleShortVersionString</key><string>$(MARKETING_VERSION)</string>
<key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
<key>NSExtension</key><dict>
<key>NSExtensionPointIdentifier</key><string>com.apple.usernotifications.service</string>
<key>NSExtensionPrincipalClass</key><string>$(PRODUCT_MODULE_NAME).NotificationService</string>
</dict></dict></plist>`);
  const existing=Object.values(project.pbxNativeTargetSection()).some(t=>t.name?.replace(/"/g,'')===name);
  if(!existing){
    const target=project.addTarget(name,'app_extension',name,bundleIdentifier);
    project.addBuildPhase([name+'/NotificationService.swift'],'PBXSourcesBuildPhase','Sources',target.uuid);
    project.addBuildPhase([],'PBXFrameworksBuildPhase','Frameworks',target.uuid);
  }
  for(const file of Object.values(project.pbxFileReferenceSection())){
    if(!file.path?.includes(name)) continue;
    if(file.path.includes('NotificationService.swift'))file.sourceTree='SOURCE_ROOT';
    for(const key of Object.keys(file)) if(file[key]===undefined) delete file[key];
  }
  for(const x of Object.values(project.pbxXCBuildConfigurationSection())){
    const b=x.buildSettings;
    if(b?.PRODUCT_NAME?.replace(/"/g,'')!==name) continue;
    Object.assign(b,{SWIFT_VERSION:'5.0',APPLICATION_EXTENSION_API_ONLY:'YES',IPHONEOS_DEPLOYMENT_TARGET:'16.4',
      MARKETING_VERSION:config.ios.version??config.version,CURRENT_PROJECT_VERSION:config.ios.buildNumber??'1',
      TARGETED_DEVICE_FAMILY:'"1,2"',CODE_SIGN_STYLE:'Automatic'});
    if(config.ios.appleTeamId)b.DEVELOPMENT_TEAM=config.ios.appleTeamId;
  }
}
module.exports=config=>{
  const eas=(config.extra??={}).eas??={};
  const ios=((eas.build??={}).experimental??={}).ios??={};
  const list=ios.appExtensions??=[];
  if(!list.some(e=>e.targetName===name))list.push({targetName:name,bundleIdentifier:config.ios.bundleIdentifier+'.'+name});
  return withXcodeProject(config,mod=>{
    addExtension(mod.modResults,mod.modRequest.platformProjectRoot,mod);
    return mod;
  });
};
module.exports.addExtension=addExtension;
